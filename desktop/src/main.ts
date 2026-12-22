import {mountLists,resetLists} from "./continuous";
import {stationGenreMatches} from "./genres";
import { createIcons, icons } from "lucide";
import { Service, events, type State, type Song, type Playlist, type Profile, type Podcast, type RemotePlaylist, type SmartPlaylist, type PlaylistRule } from "./mygo";
import { artwork } from "./artwork";
import { skins, selectedSkin, skinPreviewStyle, applySkin, restoreSkin, observeSystemAppearance } from "./skins";
import { parseLyrics, activeLyric, type LyricLine } from "./lyrics";
import { t, setLanguage, getLanguage, languages } from "./i18n";
import "./style.css";
import "./visual.css";
import "./features.css";
import "./lyrics.css";
import "./skins.css";
import "./player.css";
import "./interaction.css";
import {upstreamView} from "./upstream-view";
import {bindStationSidebar,nativeStationToolbar} from "./station-window";
import {stationView} from "./station-view";
import {setStationStyles} from "./station-styles";
import {trackColumns} from "./columns";
import {bindCatalog} from "./catalog";
import {isFolder,trail,localDirectory,remoteDirectory} from "./folders";
import type {FolderEntry} from "./mygo";
import {ratings,bindRatingFilter,bindFlyouts} from "./music-actions";
import {bindAccountMenu,dismissAccountMenu} from "./account-menu";
import {playerIcon} from "./station-icons";
import { AudioEffects, equalizerBands, eqFrequencies } from "./audio-effects";
import { smartSongs, possibleDuplicates, listeningStats } from "./collection";
import { defaultShortcuts, shortcutChord, shortcutLabel, shortcuts } from "./shortcuts";
import { developerAppsSection } from "./developer-apps";
import { version } from "../package.json";

const parameters = new URLSearchParams(location.search);
const demo = parameters.has("demo");
let cloudSupported = demo;
let platform = demo && parameters.get("platform") === "windows" ? "windows" : "darwin";
const app = document.querySelector<HTMLDivElement>("#app")!;
let state: State = { updatedAt: 0, cached: [], profiles: [], playlists: [], imports: [], history: [], favorites: [], favoriteSongs: [], settings: {}, lyrics: {}, podcasts: [], stats: {}, queueHistory: [] };
let songs: Song[] = [], shownSongs: Song[] = [], queue: Song[] = [], current = -1;
let source = "local", view = "library", search = "", busy = true, error = "", panel = "", lyrics = "";
let shuffle = false, repeat: "off" | "all" | "one" = "off", crossfading = false, playGeneration = 0;
const pageSize=100;
let page=0,queuePage=-1;
let resumePosition = 0, lastPlaybackSave = 0, nowPlaying = false;
let loadingTrack="";
let lyricsLoading=false,lyricsError="",lyricRequest=0,lyricsSong="";
let parsedLyricsText="",parsedLyrics:LyricLine[]=[],lyricScrollPausedUntil=0;
let searchScope: keyof typeof searchFields = "library";
type LocationState={view:string;search:string;scope:keyof typeof searchFields;scroll:number};
let backStack: LocationState[] = [], forwardStack: LocationState[] = [];

let selected = new Set<string>();
let queueSelection=-1;
let audio = new Audio(), otherAudio = new Audio();
audio.crossOrigin = "anonymous";otherAudio.crossOrigin = "anonymous";
let timer: ReturnType<typeof setTimeout> | undefined;
const effects = new AudioEffects();
let miniMode=false,miniPinned=true,abStart:number|null=null,abEnd:number|null=null;
let listenedSeconds=0,lastListenPosition=0,playCountRecorded=false,spectrumFrame=0;
let shows: Podcast[] | null = null;
let serverPlaylists: RemotePlaylist[] = [], serverPlaylistSongs: Song[] = [];
let radioSongs: Song[] = [], cachedSongs: Song[] = [], episodeSongs: Song[] = [];
let lastUpdate = 0;
const downloadJobs: string[] = [];
let downloading = false, activeDownload = "", onlineKeyword = "", onlineError = "";
let loadGeneration=0, navigationGeneration=0, sleepDeadline=0, sleepMinutes=0;
const registeredSongs=new Set<string>();
let shuffleRemaining:string[]=[],shuffleHistory:string[]=[];
let modalFocus:HTMLElement|null=null;
let randomMix:Song[]=[],recentMix:Song[]=[],queueTitle="";
const builtInMixes=[["recent","Recently played","Continue from your listening history.","history"],["frequent","Most played","Your most played tracks, based on recorded listening.","chart-no-axes-combined"],["random","Random discovery","Rediscover your library in a new order.","shuffle"],["rated","Highly rated","Tracks you rated four stars or higher.","star"],["added","Recently added","Explore the latest additions to your music source.","sparkles"],["downloaded","Downloaded","Music available from your offline cache.","download"]];
let rendered = { content: "", panel: "", expanded: false, song: "", playing: false };
const nav = [["library","Library","library"],["favorites","Favorites","heart"],["playlists","Playlists","list-music"],["albums","Albums","disc-3"],["artists","Artists","mic-2"],["songs","All songs","music-2"],["mixes","Smart mixes","sparkles"],["server-playlists","Server playlists","server"],["folders","Folders","folders"],["composers","Composers","pencil"],["genres","Genres","tags"],["local","Local music","folder-open"],["downloads","Downloads","download"],["history","History","history"],["statistics","Listening stats","chart-no-axes-combined"],["duplicates","Possible duplicates","copy"],["radio","Radio","radio"],["podcasts","Podcasts","podcast"]];

/** 转义用户与服务器内容，禁止音乐标签被解释为 HTML。 */
function h(value: unknown): string { return String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!)); }
function icon(name: string): string { return `<i data-lucide="${h(name)}" aria-hidden="true"></i>`; }
/** 将媒体地址转换为 Windows WebView2 支持的本机协议映射。 */
function mediaURL(address: string): string { return platform === "windows" ? address.replace(/^music:\/\/localhost\//, "http://music.localhost/") : address; }
/** 返回本地原创封面或后端代理的真实封面。 */
function cover(song: Song): string { return song.artwork ? mediaURL(song.artwork) : artwork(song.album || song.title); }
/** 使用当前封面营造柔和环境色，图像层不参与交互或辅助阅读。 */
function ambientArtwork(song: Song): string {
 return `<div class="ambient-art" aria-hidden="true" style="--ambient-phase:-${Math.round(performance.now()/1000)%24}s"><img src="${h(cover(song))}" data-cover="${h(song.album)}" alt=""><img src="${h(cover(song))}" data-cover="${h(song.album)}" alt=""></div>`;
}
/** 绘制播放状态指示，只表达播放状态，不模拟音频频谱。 */
function playbackIndicator(): string { return '<span class="playback-indicator" aria-hidden="true"><span></span><span></span><span></span><span></span></span>'; }
/** 歌词加载、失败和纯文本使用独立状态，同步歌词可点击跳转到真实时间。 */
function lyricContent(): string {
 if(lyricsLoading)return `<div class="lyrics-empty" role="status">${icon("loader-circle")}<p>${t("Finding lyrics…")}</p></div>`;
 const lines=lyricLines();
 if(lines.length)return lines.map((line,index)=>line.time>=0?`<button class="lyric-line" data-lyric-index="${index}" data-seek="${line.time}" aria-label="${h(`${duration(line.time)} · ${line.text||t("Instrumental")}`)}">${h(line.text||"♪")}</button>`:`<p class="lyric-line plain-lyric">${h(line.text)}</p>`).join("");
 return `<div class="lyrics-empty"><span class="lyrics-empty-mark">${icon(lyricsError?"wifi-off":"audio-lines")}</span><p>${t(!queue[current]?"Choose a song to see lyrics":lyricsError?"Lyrics unavailable. Check your connection and retry.":"No lyrics available")}</p>${queue[current]?`<div class="actions"><button class="button subtle" data-action="retry-lyrics">${icon("refresh-cw")}${t("Retry")}</button><button class="button subtle" data-action="edit-lyrics">${icon("plus")}${t("Edit lyrics")}</button></div>`:""}</div>`;
}
/** 从收藏快照与已加载音乐源合并歌曲，切换音乐源和离线时不隐藏其他来源的收藏。 */
function favoriteSongs(): Song[] {
 const known=new Map([...state.favoriteSongs,...state.imports,...state.cached,...state.history,...state.playlists.flatMap(list=>list.songs),...songs,...queue].map(song=>[song.id,song]));
 const result=state.favorites.map(id=>known.get(id)).filter((song):song is Song=>!!song);
 return result.reverse();
}
/** 首页使用可见快捷入口，不要求滚过专辑区才能找到收藏与歌单。 */
function collectionShortcuts():string {
 return `<div class="collection-shortcuts"><button data-view="favorites">${icon("heart")}<strong>${t("Favorites")}</strong><small>${favoriteSongs().length}</small>${icon("chevron-right")}</button><button data-view="playlists">${icon("list-music")}<strong>${t("Playlists")}</strong><small>${state.playlists.length}</small>${icon("chevron-right")}</button></div>`;
}

/** 收藏集合默认展示全部音乐源，提供当前源筛选并保留播放、多选和歌单操作。 */
function favoritesContent(libraryControls:()=>string,songTable:(list:Song[])=>string):string {
 return `<div class="page-heading"><p class="eyebrow">${t("Favorites, in one place")}</p><h1>${t("Favorites")} <small>${shownSongs.length}</small></h1><div class="favorites-controls"><label>${t("Music source")}<select id="favorites-scope"><option value="all" ${state.settings[libraryPreference("favoritesScope")]!=="current"?"selected":""}>${t("All sources")}</option><option value="current" ${state.settings[libraryPreference("favoritesScope")]==="current"?"selected":""}>${h(state.profiles.find(profile=>profile.id===source)?.name||t("Local music"))}</option></select></label><div class="actions"><button class="button primary" data-action="play-all" ${shownSongs.length?"":"disabled"}>${icon("play")}${t("Play all")}</button><button class="button" data-action="shuffle-all" ${shownSongs.length?"":"disabled"}>${icon("shuffle")}${t("Shuffle")}</button></div></div></div>${shownSongs.length?`${libraryControls()}${songTable(shownSongs)}`:`<div class="favorites-empty">${icon("heart")}<p>${t("No favorites yet")}</p><button class="button" data-view="songs">${t("Browse your own collection")}</button></div>`}`;
}
/** 显示同步状态与跟随、设置和编辑操作，两处歌词视图保持相同行为。 */
function lyricToolbar():string {
 return `<div class="lyric-toolbar"><span class="lyric-status">${t(lyricsLoading?"Finding lyrics…":lyricLines().some(line=>line.time>=0)?"Synced lyrics":lyricLines().length?"Plain lyrics":"Lyrics")}</span><div>${tool("follow-lyrics","focus","Follow lyrics",state.settings.lyricAutoScroll!=="false")}${tool("lyric-settings","settings-2","Lyric settings")}${tool("edit-lyrics","pencil","Edit lyrics")}</div></div>`;
}
/** 将时长转换为播放器显示格式。 */
function duration(seconds: number): string { if (!Number.isFinite(seconds)||seconds<0) return "0:00";return `${Math.floor(seconds/60)}:${Math.floor(seconds%60).toString().padStart(2,"0")}`; }
/** 返回原生窗口或浏览器演示状态。 */
async function refreshState(): Promise<void> {
 if(!demo){
  state=await Service.snapshot();
  importedRatings.clear();
 }
 state.stats??={};state.favoriteSongs??=[];state.queueHistory??=[];
 applySettings();
 if(stationActive())registerSongs(songs);
}
/** 将保存的外观偏好应用到窗口。 */
function stationActive(){return selectedSkin(state.settings.skin).id==="station";}
function libraryPreference(key:"librarySort"|"sortDescending"|"favoritesScope"){
 return stationActive()?"station."+key:key;
}
let activeInterface:boolean|undefined;
let stationEvents:AbortController|undefined;
let refreshToolbar=()=>{};
let genreEpoch=0;
const importedRatings=new Map<string,number>();
function resetGenres(){
 genreEpoch++;
 serverGenres=undefined;
 genreMembers.clear();
 genreCovers.clear();
}

// Change the library UI without replacing the audio elements or the native subscriptions.
function syncInterface(){
 const station=stationActive();
 if(activeInterface===station)return;
 const switching=activeInterface!==undefined;
 activeInterface=station;
 const prefs=state.settings;
 if(station){
  // Carry over the first release's unscoped preferences once.
  for(const key of ["librarySort","sortDescending","favoritesScope"] as const){
   prefs[libraryPreference(key)]??=prefs[key]||({librarySort:"default",sortDescending:"false",favoritesScope:"all"})[key];
  }
 }
 if(prefs.librarySort&&!["default","title","artist","album","duration","trackNumber"].includes(prefs.librarySort)){
  prefs["station.librarySort"]??=prefs.librarySort;
  prefs["station.sortDescending"]??=prefs.sortDescending||"false";
  delete prefs.librarySort;delete prefs.sortDescending;
 }
 stationEvents?.abort();
 stationEvents=undefined;
 app.classList.remove("station-sidebar-hidden");
 setStationStyles(station);
 if(switching){
  navigationGeneration++;
  backStack=[];forwardStack=[];search="";searchScope="library";
  page=0;queuePage=-1;queueSelection=-1;selected.clear();ratings.clear();
  customSort.key="default";customSort.descending=false;
  lastRowClick.key="";rangeStart="";remoteEntries=null;underQueueScroll=0;
  resetLists();refreshLists=()=>{};resetGenres();
  if(view!=="settings")view="library";
  error="";onlineError="";busy=false;
 }
 if(!station){
  // Revert only metadata derived from the server. Keep user edits and play counts.
  for(const [id,rating] of importedRatings){
   const stats=state.stats[id];
   if(stats?.ratingOrigin==="station"){
    stats.rating=rating;
    delete stats.ratingOrigin;
   }
  }
  importedRatings.clear();
  return;
 }
 stationEvents=new AbortController();
 const {signal}=stationEvents;
 window.addEventListener("blur",()=>dismissAccountMenu(),{signal});
 document.addEventListener("pointerdown",event=>{
  if(!(event.target as Element).closest(".window-strip .account,.station-connection"))dismissAccountMenu();
  if(!(event.target as Element).closest(".station-output"))document.querySelector(".station-output[open]")?.removeAttribute("open");
 },{signal});
 if(!demo&&!stockCovers.size)void loadStockCovers();
 if(switching){
  registerSongs(songs);
  void loadStationGenres(source,loadGeneration);
 }
}

function applySettings(): void { document.documentElement.dataset.platform=platform; applySkin(state.settings,true);syncInterface();if(state.settings.language)setLanguage(state.settings.language);startSpectrum(); }
/** 使用原创虚构音乐资料预览真实界面，不在正式应用中注入演示数据。 */
function demoState(): void {
 const albums=["Quiet Architecture","The Blue Hour","Soft Focus","After the Rain","A Place to Stay","Late Light","Sunday Morning","Open Water","Small Hours","Still Life","Golden Air","Slow Motion"];
 songs=albums.flatMap((album,i)=>[0,1,2].map(j=>({id:`demo-${i}-${j}`,profileID:"demo",title:["First Light","Somewhere, Slowly","Home Again"][j],artist:["SynoMusic Studio","The Quiet Ensemble","North Window","Soft Signals"][i%4],album,genre:["Ambient","Jazz","Acoustic"][i%3],duration:184+i*9+j*22,trackNumber:j+1,libraryPath:`/Music/${i%4}/${album}/${j+1}.flac`,codec:"FLAC",artwork:artwork(album)})));
 state.profiles=[{id:"demo",providerType:"synologyAudioStation",name:t("Demo library"),host:"demo.local",port:5001,scheme:"https",username:"demo",isQuickConnect:false,ignoreInvalidCertificate:false}];
 state.favorites=[songs[0].id,songs[4].id];state.history=songs.slice(3,8);state.playlists=[{id:"evening",name:"Evening, uninterrupted",songs:songs.slice(0,8)}];source="demo";
 queue=[songs[0],songs[4],songs[8]];current=0;state.settings.skin=selectedSkin(parameters.get("skin")||undefined).id;state.settings.appearance=parameters.get("appearance")||"system";
}
/** 显示操作结果，不阻断当前播放。 */
function toast(message: string): void { document.querySelector(".toast")?.remove();const node=document.createElement("div");node.className="toast";node.role="status";node.textContent=message;document.body.append(node);setTimeout(()=>node.remove(),4500); }
/** 包装异步界面操作并呈现错误。 */
async function run(action:()=>Promise<unknown>): Promise<void> { try{await action();}catch(e){toast(errorText(e));} }
/** 翻译已知连接错误，未知错误保留原文以便排查。 */
function errorText(error:unknown):string { return t((error instanceof Error?error.message:String(error)).replace(/^Error:\s*/,"")); }
/** 登记已在后端加载的歌曲，离线播放无需重复请求服务器。 */
function registerSongs(list:Song[],fresh=false): void {
 const station=stationActive();
 for(const song of list){
  registeredSongs.add(song.id);
  if(!station)continue;
  const stats=state.stats[song.id];
  if(song.stationRating==null||stats?.ratingOrigin==="local"||(!stats?.ratingOrigin&&stats?.rating))continue;
  if(!fresh&&stats?.ratingOrigin==="station")continue;
  if(!importedRatings.has(song.id))importedRatings.set(song.id,stats?.rating??0);
  state.stats[song.id]={playCount:stats?.playCount||0,lastPlayed:stats?.lastPlayed||0,rating:song.stationRating,ratingOrigin:"station"};
 }
}
/** 从保存快照登记跨资料库播放条目，只有缺失条目时才请求服务器。 */
async function ensureSong(song:Song): Promise<void> {
 if(demo||registeredSongs.has(song.id)||["local","radio","podcast"].includes(song.profileID))return;
 const cached=await Service.cachedLibrary(song.profileID);registerSongs(cached);
 if(!registeredSongs.has(song.id))registerSongs(await Service.songs(song.profileID));
}
// A saved profile can be reconnected explicitly, never by a background cover request.
function reconnectIfNeeded(id:string):boolean {
 if(!state.signedOut?.includes(id))return false;
 const profile=state.profiles.find(p=>p.id===id);
 if(profile)serverModal(profile);
 return true;
}

let signingOut=false;
async function signOut():Promise<void> {
 if(signingOut||source==="local")return;
 const id=source;
 signingOut=true;
 try{
  const confirmed=demo||await Service.signOut(id);
  (state.signedOut??=[]).push(id);
  if(queue.some(song=>song.profileID===id)){
   const active=queue[current];
   cancelTransition();
   queue=queue.filter(song=>song.profileID!==id);
   current=queue.indexOf(active);
   if(current<0){
    current=queue.length?0:-1;
    lyricRequest++;lyrics="";lyricsLoading=false;lyricsSong="";nowPlaying=false;
    stopPlayback();
   }
   if(!queue.length)queueTitle="";
   resetShuffle();savePlayback();
  }
  if(source===id){
   view="library";search="";searchScope="library";panel="";state.settings.source="local";
   await loadSource("local");
  }
  if(!confirmed)toast(t("Signed out locally. The server could not confirm sign-out."));
 }finally{signingOut=false;}
}

/** 加载所选服务器的音乐库并保留可恢复的错误状态。 */
async function loadSource(id: string): Promise<void> {
 if(stationActive()&&source!==id){ratings.clear();backStack=[];forwardStack=[];remoteEntries=null;if(isFolder(view)||familyRoute(view)||view==="shared"||view.startsWith("server-playlist:"))view="library";}
 resetGenres();
 const generation=++loadGeneration;++navigationGeneration;const previousSongs=songs;source=id;error="";selected.clear();serverPlaylists=[];serverPlaylistSongs=[];recentMix=[];randomMix=[];songs=demo?previousSongs:[];busy=true;render();
 try{
  const cached=demo?songs:await Service.cachedLibrary(id);if(generation!==loadGeneration)return;
  if(cached.length){songs=cached;registerSongs(cached);busy=false;render();}
  const result=demo?songs:await Service.songs(id);if(generation!==loadGeneration)return;
  songs=result;registerSongs(result,true);state.settings.source=id;void loadStationGenres(id,generation);
  if(!demo)await Service.saveSettings(state.settings);
 }catch(e){if(generation!==loadGeneration||requiresDSMCode(id,e))return;if(songs.length){toast(t("Using saved library. Server unavailable."));}else error=errorText(e);}
 finally{if(generation===loadGeneration){busy=false;render();}}
}
/** 按当前入口、专辑、艺人或歌单计算歌曲视图。 */
function stationSongs(): Song[] {
 const family=familyRoute(view);
 let result=family?familyTracks(family.name,family.artist,family.album):songs;
 if(view.startsWith("composer:"))result=songs.filter(s=>(s.composer||"")===view.slice(9));
 if(view==="downloads")result=cachedSongs;
 if(view==="radio")result=radioSongs;
 if(view==="user-radio")result=state.radioStations||[];
 if(view==="favorite-radio")result=favoriteSongs().filter(song=>song.profileID==="radio");
 if(view.startsWith("podcast:"))result=episodeSongs;
 if(view==="favorites")result=favoriteSongs().filter(song=>state.settings[libraryPreference("favoritesScope")]!=="current"||song.profileID===source);
 if(view==="history")result=state.history||[];
 if(view==="local")result=state.imports||[];
 if(view.startsWith("album:"))result=songs.filter(s=>albumID(s)===view.slice(6)||s.album===view.slice(6));
 if(view.startsWith("artist:"))result=songs.filter(s=>s.artist===view.slice(7)||s.albumArtist===view.slice(7));
 if(view==="shared"||view.startsWith("server-playlist:"))result=serverPlaylistSongs;
 else if(view.startsWith("genre:"))result=songs.filter(s=>s.genre===view.slice(6)||s.genre?.trim()===view.slice(6));
 else if(isFolder(view)&&!globalSearch()){
  const provider=state.profiles.find(p=>p.id===source)?.providerType||"local";
  directory=remoteEntries?remoteDirectory(remoteEntries,songs):localDirectory(songs,provider,trail(view));
  directory.children.sort((a,b)=>collator.compare(a.name,b.name));
  result=directory.files.sort((a,b)=>collator.compare(directory.names.get(a.id)!,directory.names.get(b.id)!));
 }
 else if(view.startsWith("playlist:")){const playlist=state.playlists.find(p=>p.id===view.slice(9));result=playlist?.smart?smartSongs(songs,playlist.smart,state.stats,state.favorites,new Set(cachedSongs.map(song=>song.id))):playlist?.songs||[];}
 if(view==="duplicates")result=possibleDuplicates(songs);
 if(view==="statistics")result=listeningStats(songs,state.stats).top;
 if(view.startsWith("mix:"))result=builtInMixSongs(view.slice(4));
 if(globalSearch())result=songs;
 if(ratings.size)result=result.filter(song=>ratings.has(songRating(song.id)));
 const filtered=search.trim()?result.filter(queryMatches):result;
 if(customTrackOrder())return orderSongs(filtered,customSort.key,customSort.descending);
 return orderSongs(filtered);
}

/** 将 Audio Station 的系统歌单文案键转换成当前语言，保留自建歌单的名称。 */
function serverPlaylistName(name: string): string { return name === "SYNO_AUDIO_SHARED_SONGS" || name === "__SYNO_AUDIO_SHARED_SONGS__" ? t("Shared songs") : name; }
/** 返回当前内容标题。 */
const stationTitles:Record<string,string>={library:"Home",songs:"All Music",folders:"By Folder",albums:"By Album",artists:"By Artist",composers:"By Composer",genres:"By Genre",playlists:"All Playlist","mix:added":"Recently Added",radio:"Radio Browser"};
function title(): string {
 if(!stationActive())return upstreamView(viewContext()).title();
 const family=familyRoute(view);
 if(family){
  const path=[family.name];
  if(family.artist!==undefined)path.push(family.artist||t("Unknown artist"));
  if(family.album!==undefined)path.push(JSON.parse(family.album)[0]);
  return path.join(" / ");
 }
 if(view==="shared")return t("Shared songs");
 if(getLanguage()==="en"&&stationTitles[view])return stationTitles[view];
 if(view==="user-radio")return t("User-defined radio");if(view==="favorite-radio")return t("My favorite radio"); if(view.startsWith("composer:"))return view.slice(9)||t("Unknown composer"); if(view==="mix:random")return "Random100";if(view.startsWith("mix:"))return t(builtInMixes.find(mix=>mix[0]===view.slice(4))?.[1]||"Smart mixes");if(view.startsWith("server-playlist:"))return serverPlaylistName(serverPlaylists.find(p=>p.id===view.slice(16))?.name||t("Server playlists"));if(view.startsWith("genre:"))return view.slice(6);if(view.startsWith("folder:"))return t("Folders"); if(view.startsWith("podcast:"))return [...(shows||[]),...state.podcasts].find(p=>p.id===view.slice(8))?.title||t("Podcasts");if(view.startsWith("album:")){try{return JSON.parse(view.slice(6))[0];}catch{return view.slice(6);}}if(view.startsWith("artist:"))return view.slice(7);if(view.startsWith("playlist:"))return state.playlists.find(p=>p.id===view.slice(9))?.name||t("Playlists");return t(nav.find(n=>n[0]===view)?.[1]||"Settings"); }
/** 生成可聚焦的工具按钮，暂不可用的操作保留一致布局并禁止触发。 */
function tool(action: string,name: string,label: string,active=false,disabled=false): string { return `<button class="icon-button${active?" active":""}" data-action="${action}" title="${h(t(label))}" aria-label="${h(t(label))}" ${["shuffle","repeat","lyrics","queue","pin-mini","follow-lyrics","now-playing"].includes(action)?`aria-pressed="${active}"`:""} ${disabled?"disabled":""}>${icon(name)}</button>`; }

/** 以专辑名和专辑艺人区分同名发行，兼容旧版仅存专辑名的入口。 */
function albumID(song: Song): string { return JSON.stringify([song.album || song.title, song.albumArtist || ""]); }
/** 返回独立专辑，合辑优先使用服务器提供的专辑艺人。 */
function uniqueAlbums(list: Song[]): Song[] { return [...new Map(list.map(song=>[albumID(song),song])).values()]; }
/** 将时长格式化为合集概要。 */
function collectionDuration(list: Song[]): string { const minutes=Math.round(list.reduce((total,song)=>total+song.duration,0)/60);return minutes>=60?`${Math.floor(minutes/60)} ${t("hours")} ${minutes%60} ${t("minutes")}`:`${minutes} ${t("minutes")}`; }
/** 按用户选择稳定排序；专辑默认按碟号与音轨播放。 */
const customSort={key:"default",descending:false};
function customTrackOrder(){
 return !globalSearch()&&(view.startsWith("mix:")||view.startsWith("playlist:")&&!!state.playlists.find(p=>p.id===view.slice(9))?.smart);
}
function orderSongs(list: Song[],key=state.settings[libraryPreference("librarySort")]||"default",descending=state.settings[libraryPreference("sortDescending")]==="true"): Song[] {
 if(key==="default")return view.startsWith("album:")||familyRoute(view)?.album?[...list].sort((a,b)=>(a.discNumber||0)-(b.discNumber||0)||a.trackNumber-b.trackNumber):list;
 const direction=descending?-1:1;
 return [...list].sort((a,b)=>{
  if(key==="trackNumber")return direction*((a.discNumber||0)-(b.discNumber||0)||a.trackNumber-b.trackNumber);
  if(key==="rating")return direction*((state.stats[a.id]?.rating||0)-(state.stats[b.id]?.rating||0));
  const x=a[key as keyof Song],y=b[key as keyof Song];
  return direction*(typeof x==="number"&&typeof y==="number"?x-y:collator.compare(String(x||""),String(y||"")));
 });
}
/** 保存浏览历史并加载需要远端请求的页面。 */
async function navigate(destination: string, history=true): Promise<void> {
 const smart=destination.startsWith("playlist:")?state.playlists.find(item=>item.id===destination.slice(9))?.smart:undefined;
 if(smart&&smart.sourceID!==source){if(reconnectIfNeeded(smart.sourceID))return;await loadSource(smart.sourceID);}
 const generation=++navigationGeneration,profile=source;
 const station=stationActive();
 if(history&&(destination!==view||(station&&search))){
  backStack.push({view,search,scope:searchScope,scroll:contentScroll()});forwardStack=[];
 }
 if(station){
  if(view!==destination){customSort.key="default";customSort.descending=false;}
  ratings.clear();rangeStart="";lastRowClick.key="";
  if(stationQueue())panel="";
 }
 page=0;
 view=destination;if(destination==="settings")searchScope="library";nowPlaying=false;search="";selected.clear();error="";busy=false;onlineError="";onlineKeyword="";
 try {
  if(station){
   const family=familyRoute(destination);
   if(family&&serverGenres?.includes(family.name)&&!genreMembers.has(family.name)){
    busy=true;render();
    await loadFamily(profile,family.name,loadGeneration);
   }
   if(isFolder(destination)){
    remoteEntries=null;
    if(!demo&&state.profiles.find(p=>p.id===profile)?.providerType==="synologyAudioStation"&&!songs.some(song=>song.libraryPath?.includes("/"))){
     busy=true;render();
     const entries=await Service.stationFolder(profile,trail(destination).at(-1)?.id||"");
     if(generation===navigationGeneration)remoteEntries=entries;
    }
   }
   if(destination==="shared"){
    busy=true;serverPlaylistSongs=[];render();
    const lists=demo?[]:await Service.serverPlaylists(profile);
    if(generation!==navigationGeneration)return;
    serverPlaylists=lists;
    const shared=lists.find(p=>["SYNO_AUDIO_SHARED_SONGS","__SYNO_AUDIO_SHARED_SONGS__"].includes(p.name));
    if(shared){
     const tracks=await Service.serverPlaylistSongs(profile,shared.id);
     if(generation===navigationGeneration){serverPlaylistSongs=tracks;registerSongs(tracks);}
    }
   }
   if(generation!==navigationGeneration)return;
  }
  if(destination==="server-playlists"||destination.startsWith("server-playlist:")){
   busy=true;render();
   if(destination==="server-playlists"){const result=demo?[{id:"demo-remote",name:"Evening, uninterrupted",count:8}]:await Service.serverPlaylists(profile);if(generation===navigationGeneration)serverPlaylists=result;}
   else{const result=demo?songs.slice(0,8):await Service.serverPlaylistSongs(profile,destination.slice(16));if(generation===navigationGeneration){serverPlaylistSongs=result;registerSongs(result);}}
  }
  if(destination==="mix:random")randomMix=randomizedSongs(songs).slice(0,station?100:80);
  if(destination==="mix:added"){busy=true;recentMix=[];render();const result=demo?[...songs].reverse().slice(0,120):await Service.recentSongs(profile);if(generation===navigationGeneration){recentMix=result;registerSongs(result);}}
  if(destination==="downloads"){busy=true;render();const result=demo?songs:await Service.downloads();if(generation===navigationGeneration){cachedSongs=result;registerSongs(result);}}
  if(destination==="radio"){busy=true;render();const result=demo?songs:await Service.radio("");if(generation===navigationGeneration){radioSongs=result;registerSongs(result);}}
  if(destination==="podcasts")shows=null;
 }catch(e){if(generation===navigationGeneration)error=errorText(e);}
 finally{if(generation===navigationGeneration){busy=false;render();document.querySelector(".content")?.scrollTo(0,0);}}
}
/** 绘制专辑或艺人详情及可操作的关联资料库入口。 */
function collectionHeader(title:()=>string,albumCard:(song:Song)=>string): string {
 const first=shownSongs[0];if(!first)return "";
 const artist=view.startsWith("artist:");const names=[...new Set(shownSongs.map(song=>song.albumArtist||song.artist).filter(Boolean))];
 const artistName=names.length===1?names[0]:t("Various artists");
 return `<section class="collection-header ${artist?"artist-detail":""}"><img src="${h(cover(first))}" data-cover="${h(first.album)}" alt="${h(title())}"><div><p class="eyebrow">${t(artist?"Artists":"Albums")}</p><h1>${h(title())}</h1>${!artist?`<button class="text-link" data-view="artist:${h(artistName)}">${h(artistName)}</button>`:""}<p class="muted">${shownSongs.length} ${t("Tracks")} · ${collectionDuration(shownSongs)}${first.year?` · ${first.year}`:""}</p><div class="actions"><button class="button primary" data-action="play-all">${icon("play")}${t("Play all")}</button><button class="button" data-action="shuffle-all">${icon("shuffle")}${t("Shuffle")}</button><button class="button" data-action="queue-next-all">${icon("list-start")}${t("Play next")}</button><button class="button" data-action="queue-last-all">${icon("list-end")}${t("Add to queue")}</button></div></div></section>${artist?`<div class="section-title"><h2>${t("Albums")}</h2></div><div class="album-grid">${uniqueAlbums(shownSongs).map(albumCard).join("")}</div><div class="section-title"><h2>${t("All songs")}</h2></div>`:""}`;
}
/** 保存队列、当前位置和模式，恢复时保持暂停，避免启动时突然播放。 */
function savePlayback(): void {
 if(demo)return;
 try{localStorage.setItem("synomusic.playback",JSON.stringify({queue,current,position:audio.src?audio.currentTime:resumePosition,shuffle,repeat,shuffleRemaining,shuffleHistory,queueTitle}));}catch{ /* 浏览器存储不可用时仍允许继续播放。 */ }
}
/** 恢复上次播放的有效条目，使用新加载的音乐标签更新旧快照。 */
function restorePlayback(): void {
 if(demo)return;
 try{const saved=JSON.parse(localStorage.getItem("synomusic.playback")||"null");if(!saved||!Array.isArray(saved.queue))return;const known=new Map([...state.cached,...state.history,...songs].map(song=>[song.id,song]));queue=saved.queue.filter((song:Song)=>song&&typeof song.id==="string"&&typeof song.profileID==="string"&&typeof song.title==="string").slice(0,10000).map((song:Song)=>known.get(song.id)||song);current=queue.length?Math.max(0,Math.min(queue.length-1,Math.trunc(Number(saved.current)||0))):-1;resumePosition=Math.max(0,Number(saved.position)||0);if(queue[current]?.duration>0&&resumePosition>=queue[current].duration-1)resumePosition=0;queueTitle=typeof saved.queueTitle==="string"?saved.queueTitle:"";shuffle=saved.shuffle===true;repeat=saved.repeat==="all"||saved.repeat==="one"?saved.repeat:"off";lyrics=state.lyrics[queue[current]?.id]||"";resetShuffle();if(Array.isArray(saved.shuffleRemaining))shuffleRemaining=saved.shuffleRemaining.filter((id:unknown)=>typeof id==="string"&&queue.some(song=>song.id===id));if(Array.isArray(saved.shuffleHistory))shuffleHistory=saved.shuffleHistory.filter((id:unknown)=>typeof id==="string"&&queue.some(song=>song.id===id));}catch{ /* 忽略损坏的旧播放现场，不影响资料库加载。 */ }
}
/** 修改队列并保持当前歌曲身份，删除当前项时立即切换或停止。 */
async function editQueue(index:number,operation:string,target=-1): Promise<void> {
 queuePage=-1;
 if(index<0||index>=queue.length)return;
 const removing=operation==="remove";
 const destination=target>=0?target:index+(operation==="up"?-1:1);
 if(!removing&&(destination<0||destination>=queue.length))return;
 cancelTransition();const wasPlaying=!audio.paused;
 const [song]=queue.splice(index,1);
 if(!removing)queue.splice(destination,0,song);
 queueSelection=removing?-1:destination;
 // The same song may occur more than once. Follow the playing position.
 if(removing&&index===current){
  audio.pause();audio.removeAttribute("src");audio.load();resumePosition=0;
  current=queue.length?Math.min(index,queue.length-1):-1;
  if(wasPlaying&&current>=0)await play(current);else syncNowPlaying();
 }else if(index===current)current=destination;
 else if(index<current&&(removing||destination>=current))current--;
 else if(index>current&&!removing&&destination<=current)current++;
 resetShuffle();savePlayback();render();
}
/** 将歌曲添加到下一首或队尾；空队列只准备歌曲，不自动播放。 */
function enqueue(list:Song[],next=false): void { if(!list.length)return;queuePage=-1;cancelTransition();queue.splice(next?Math.max(0,current+1):queue.length,0,...list);if(current<0)current=0;resetShuffle();savePlayback();render();toast(t(next?"Play next":"Added to queue")); }
/** 用指针捕获完成窗口内拖放排序，保留歌曲按钮的普通点击行为。 */
function bindReorderRows(root:ParentNode,selector:string,move:(from:HTMLElement,to:HTMLElement)=>Promise<void>): void {
 root.querySelectorAll<HTMLElement>(selector).forEach(row=>{
  row.onpointerdown=event=>{
   const target=event.target as HTMLElement;
   if(event.button!==0||target.closest("button,input,summary,a")&&!target.closest("[data-reorder]"))return;
   event.preventDefault();row.setPointerCapture(event.pointerId);
   const x=event.clientX,y=event.clientY;let destination:HTMLElement|null=null;
   /** 清除本次拖动高亮与临时事件。 */
   const finish=():void=>{destination?.classList.remove("drop-target");row.onpointermove=null;row.onpointerup=null;row.onpointercancel=null;if(row.hasPointerCapture(event.pointerId))row.releasePointerCapture(event.pointerId);};
   row.onpointermove=pointer=>{destination?.classList.remove("drop-target");destination=document.elementFromPoint(pointer.clientX,pointer.clientY)?.closest<HTMLElement>(selector)||null;if(destination!==row)destination?.classList.add("drop-target");};
   row.onpointerup=pointer=>{const to=destination;finish();if(to&&to!==row&&Math.hypot(pointer.clientX-x,pointer.clientY-y)>6)void run(()=>move(row,to));};
   row.onpointercancel=finish;
  };
 });
}

/** 保存本地歌单编辑，先完成持久化再更新界面。 */
async function updatePlaylist(playlist:Playlist): Promise<void> { if(!demo)await Service.savePlaylist(playlist);state.playlists=state.playlists.map(item=>item.id===playlist.id?playlist:item);render(); }
/** 显示歌单重命名表单，提交前保留原名称。 */
function renamePlaylist(): void {
 const playlist=state.playlists.find(item=>item.id===view.slice(9));if(!playlist)return;
 modal(`<h2>${t("Rename playlist")}</h2><form id="rename-playlist"><label>${t("Name")}<input name="name" required value="${h(playlist.name)}"></label><div class="actions"><button class="button primary">${t("Save")}</button><button type="button" class="button" data-action="close-modal">${t("Cancel")}</button></div></form>`);
 document.querySelector<HTMLFormElement>("#rename-playlist")!.onsubmit=event=>{event.preventDefault();const name=String(new FormData(event.currentTarget as HTMLFormElement).get("name")||"").trim();if(name)void run(async()=>{await updatePlaylist({...playlist,name});closeModal();});};
}
/** 以只读信息展示音轨标签、音质和文件位置。 */
function trackInfo(song:Song): void {
 const fields=[["Title",song.title],["Artists",song.artist],["Albums",song.album],["Album artist",song.albumArtist],["Genres",song.genre],["Year",song.year],["Track number",song.trackNumber],["Disc number",song.discNumber],["Duration",duration(song.duration)],["Codec",song.codec?.toUpperCase()],["Bitrate",song.bitrate?`${Math.round(song.bitrate/1000)} kbps`:""],["Sample rate",song.sampleRate?`${song.sampleRate/1000} kHz`:""],["Track gain",song.trackGain==null?"":`${song.trackGain} dB`],["Album gain",song.albumGain==null?"":`${song.albumGain} dB`],["File path",song.path]];
 modal(`<h2>${t("Song information")}</h2>${ratingControl(song)}<p class="audio-note muted">${t("Play count")}: ${state.stats[song.id]?.playCount||0}</p><dl class="track-information">${fields.filter(([,value])=>value).map(([key,value])=>`<div><dt>${h(t(String(key)))}</dt><dd>${h(value)}</dd></div>`).join("")}</dl><button class="button" data-action="close-modal">${t("Close")}</button>`);
}

/** 提供键盘可达的零到五星评分，不将评分与赞助状态关联。 */
function ratingControl(song:Song):string {
 const rating=state.stats[song.id]?.rating||0;
 return `<div class="rating-control" aria-label="${h(t("Rating"))}">${[1,2,3,4,5].map(value=>`<button class="${value<=rating?"rated":""}" data-rate-song="${h(song.id)}" data-rating="${value}" aria-pressed="${value===rating}" aria-label="${value}/5">${icon("star")}</button>`).join("")}<button class="clear-rating" data-rate-song="${h(song.id)}" data-rating="0">${t("Clear rating")}</button></div>`;
}

/** 洗牌独立副本，随机探索在刷新前保持顺序，不影响资料库或当前队列。 */
function randomizedSongs(list:Song[]):Song[] {
 const result=[...list];for(let i=result.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}return result;
}

/** 内置精选使用真实历史、评分、缓存与服务器顺序，不用无关歌曲填补空结果。 */
function builtInMixSongs(id:string):Song[] {
 if(id==="recent")return state.history.slice(0,80);
 if(id==="frequent")return listeningStats(songs,state.stats).top;
 if(id==="random")return randomMix;
 if(id==="rated")return songs.filter(song=>(state.stats[song.id]?.rating||0)>=4).sort((a,b)=>(state.stats[b.id]?.rating||0)-(state.stats[a.id]?.rating||0)||a.title.localeCompare(b.title));
 if(id==="added")return recentMix;
 if(id==="downloaded")return cachedSongs;
 return [];
}

/** 将空集合的原因与可采取的下一步显示在当前模块内。 */
function compactEmpty(name:string,heading:string,description:string):string {
 return `<div class="compact-empty">${icon(name)}<h3>${h(t(heading))}</h3><p>${h(t(description))}</p></div>`;
}

/** 替换或清空队列前存档，保留曲目顺序、当前歌曲和播放位置。 */
async function archiveQueue(replacement?:Song[]):Promise<void> {
 if(!queue[current]||replacement&&replacement.length===queue.length&&replacement.every((song,index)=>song.id===queue[index].id))return;
 const snapshot={id:crypto.randomUUID(),title:queueTitle||t("Queue"),createdAt:Date.now(),songs:[...queue],current,position:audio.src?audio.currentTime:resumePosition};
 if(demo){state.queueHistory=[snapshot,...state.queueHistory.filter(old=>old.songs.length!==queue.length||old.songs.some((song,index)=>song.id!==queue[index].id))].slice(0,10);}
 else state.queueHistory=await Service.archiveQueue(snapshot);
}

/** 恢复完整历史队列并继续播放，恢复动作也保存原来正在听的队列。 */
async function restoreQueue(id:string):Promise<void> {
 const snapshot=state.queueHistory.find(item=>item.id===id);if(!snapshot?.songs.length)return;
 await archiveQueue(snapshot.songs);queue=[...snapshot.songs];queueTitle=snapshot.title;shuffle=false;
 await play(Math.min(snapshot.current,queue.length-1),snapshot.position);savePlayback();
}

/** 收起所有曲目菜单，可选将键盘焦点交还到触发按钮。 */
function closeTrackMenus(restoreFocus=false):void {
 document.querySelectorAll<HTMLDetailsElement>(".track-menu[open]").forEach(menu=>{menu.open=false;if(restoreFocus)menu.querySelector<HTMLElement>("summary")?.focus();});
}

/** 固定菜单在内容可视区域内，根据余量向上展开，底部操作不被播放条裁切。 */
function bindStationTrackMenus(root:ParentNode=document):void {
 const menus=root instanceof HTMLDetailsElement?[root]:root.querySelectorAll<HTMLDetailsElement>(".track-menu");
 menus.forEach(menu=>{
  menu.onclick=event=>{if((event.target as HTMLElement).closest("button:not([aria-haspopup])"))menu.open=false;};
  if(menu.closest(".music-actions,.catalog-search"))bindFlyouts(menu);
  if(menu.closest(".music-actions,.catalog-search"))menu.addEventListener("focusout",e=>{
   if(e.relatedTarget&&!menu.contains(e.relatedTarget as Node))menu.open=false;
  });
  menu.ontoggle=()=>{
   if(!menu.open){delete menu.dataset.x;delete menu.dataset.y;return;}
   document.querySelectorAll<HTMLDetailsElement>(".track-menu[open]").forEach(other=>{if(other!==menu)other.open=false;});
   const anchor=menu.querySelector("summary")!.getBoundingClientRect(),popup=menu.querySelector<HTMLElement>("div")!,container=document.querySelector(".content-split")!.getBoundingClientRect();
   if(menu.closest(".music-actions,.catalog-search")){
    const y=Number(menu.dataset.y??anchor.bottom);
    popup.style.top=`${Math.max(4,Math.min(y,innerHeight-popup.offsetHeight-5))}px`;
    const field=menu.closest(".search-field")?.getBoundingClientRect();
    if(field)popup.style.top=`${field.bottom+1}px`;
    popup.style.left=`${Math.max(4,Math.min(Number(menu.dataset.x??field?.left??anchor.left),innerWidth-popup.offsetWidth-5))}px`;
    return;
   }
   popup.style.maxHeight=`${Math.max(100,container.height-16)}px`;
   const height=popup.offsetHeight,width=popup.offsetWidth;
   const top=anchor.bottom+6+height<=container.bottom-8?anchor.bottom+6:anchor.top-6-height;
   popup.style.top=`${Math.max(container.top+8,Math.min(top,container.bottom-height-8))}px`;
   popup.style.left=`${Math.max(12,Math.min(anchor.right-width,innerWidth-width-12))}px`;
  };
 });
 if(root!==document)return;
 const content=document.querySelector<HTMLElement>(".content");
 if(content){
  let previous=content.scrollTop;
  content.onscroll=()=>{if(content.scrollTop!==previous)closeTrackMenus();previous=content.scrollTop;};
 }
}

function bindTrackMenus():void {
 document.querySelectorAll<HTMLDetailsElement>(".track-menu").forEach(menu=>{
  menu.onclick=event=>{if((event.target as HTMLElement).closest("button"))menu.open=false;};
  menu.ontoggle=()=>{
   if(!menu.open)return;
   document.querySelectorAll<HTMLDetailsElement>(".track-menu[open]").forEach(other=>{if(other!==menu)other.open=false;});
   const anchor=menu.querySelector("summary")!.getBoundingClientRect(),popup=menu.querySelector<HTMLElement>("div")!,container=document.querySelector(".content-split")!.getBoundingClientRect();
   popup.style.maxHeight=`${Math.max(100,container.height-16)}px`;
   const height=popup.offsetHeight,width=popup.offsetWidth;
   const top=anchor.bottom+6+height<=container.bottom-8?anchor.bottom+6:anchor.top-6-height;
   popup.style.top=`${Math.max(container.top+8,Math.min(top,container.bottom-height-8))}px`;
   popup.style.left=`${Math.max(12,Math.min(anchor.right-width,innerWidth-width-12))}px`;
  };
 });
 const content=document.querySelector<HTMLElement>(".content");if(content)content.onscroll=()=>closeTrackMenus();
}

/** 编辑可重复计算的智能歌单规则，并即时显示当前资料库的匹配数量。 */
function smartPlaylistModal(playlist?:Playlist):void {
 const initial=playlist?.smart||{sourceID:source,match:"all",rules:[{field:"favorite",operator:"equals",value:"true"}],sort:"title",descending:false,limit:100};
 const fields=[["title","Title"],["artist","Artists"],["album","Albums"],["genre","Genres"],["codec","Codec"],["year","Year"],["duration","Duration (seconds)"],["rating","Rating"],["playCount","Play count"],["lastPlayed","Last played"],["favorite","Favorites"],["downloaded","Downloaded"]];
 const numericFields=["year","duration","rating","playCount"],booleanFields=["favorite","downloaded"];
 /** 根据字段限制有效比较方式，避免向用户提供无意义的规则组合。 */
 const allowed=(field:string):string[]=>field==="lastPlayed"?["withinDays","olderDays"]:booleanFields.includes(field)?["equals","notEquals"]:numericFields.includes(field)?["equals","notEquals","greater","less"]:["contains","notContains","equals","notEquals"];
 const operators=[["contains","Contains"],["notContains","Does not contain"],["equals","Is"],["notEquals","Is not"],["greater","Greater than"],["less","Less than"],["withinDays","Within days"],["olderDays","Older than days"]];
 modal(`<h2>${t(playlist?"Edit smart playlist":"New smart playlist")}</h2><form id="smart-playlist-form"><label>${t("Name")}<input name="name" value="${h(playlist?.name||"")}" required></label><label>${t("Match rules")}<select name="match"><option value="all" ${initial.match==="all"?"selected":""}>${t("All rules")}</option><option value="any" ${initial.match==="any"?"selected":""}>${t("Any rule")}</option></select></label><div class="smart-rules"></div><button class="button subtle" type="button" id="add-smart-rule">${icon("plus")}${t("Add rule")}</button><div class="form-grid"><label>${t("Sort by")}<select name="sort">${fields.filter(([key])=>!["favorite","downloaded"].includes(key)).map(([key,label])=>`<option value="${key}" ${initial.sort===key?"selected":""}>${t(label)}</option>`).join("")}</select></label><label>${t("Limit tracks")}<input name="limit" type="number" min="0" max="10000" value="${initial.limit}"></label></div><label class="checkbox-label"><input type="checkbox" name="descending" ${initial.descending?"checked":""}>${t("Descending")}</label><p class="audio-note muted" id="smart-results"></p><p class="form-error" role="alert"></p><div class="actions"><button class="button primary" type="submit">${t("Save")}</button><button class="button" type="button" data-action="close-modal">${t("Cancel")}</button></div></form>`);
 const form=document.querySelector<HTMLFormElement>("#smart-playlist-form")!;
 /** 从可见表单读取全部规则，保留用户正在编辑的值。 */
 const read=():SmartPlaylist=>{
  const data=new FormData(form),ruleFields=data.getAll("ruleField"),ruleOperators=data.getAll("ruleOperator"),values=data.getAll("ruleValue");
  return {sourceID:initial.sourceID,match:String(data.get("match")),sort:String(data.get("sort")),descending:data.has("descending"),limit:Math.min(10000,Math.max(0,Number(data.get("limit"))||0)),rules:ruleFields.map((field,index)=>({field:String(field),operator:String(ruleOperators[index]),value:String(values[index])}))};
 };
 /** 以当前真实歌曲、评分与下载状态更新规则预览。 */
 const preview=():void=>{form.querySelector("#smart-results")!.textContent=`${smartSongs(songs,read(),state.stats,state.favorites,new Set(cachedSongs.map(song=>song.id))).length} ${t("Matching tracks")}`;};
 /** 只重建规则编辑行，避免干扰名称和排序控件。 */
 const draw=(rules:PlaylistRule[]):void=>{
  form.querySelector(".smart-rules")!.innerHTML=rules.map((rule,index)=>`<div class="smart-rule"><select name="ruleField" aria-label="${h(t("Rule field"))}">${fields.map(([value,label])=>`<option value="${value}" ${rule.field===value?"selected":""}>${t(label)}</option>`).join("")}</select><select name="ruleOperator" aria-label="${h(t("Rule operator"))}">${operators.filter(([value])=>allowed(rule.field).includes(value)).map(([value,label])=>`<option value="${value}" ${rule.operator===value?"selected":""}>${t(label)}</option>`).join("")}</select>${booleanFields.includes(rule.field)?`<select name="ruleValue" aria-label="${h(t("Rule value"))}"><option value="true" ${rule.value==="true"?"selected":""}>${t("Yes")}</option><option value="false" ${rule.value==="false"?"selected":""}>${t("No")}</option></select>`:`<input name="ruleValue" ${numericFields.includes(rule.field)||rule.field==="lastPlayed"?'type="number" min="0" step="any"':""} value="${h(rule.value)}" aria-label="${h(t("Rule value"))}">`}<button class="icon-button" type="button" data-remove-rule="${index}" aria-label="${h(t("Remove"))}">${icon("x")}</button></div>`).join("");
  form.querySelectorAll<HTMLElement>("[data-remove-rule]").forEach(button=>button.onclick=()=>draw(read().rules.filter((_,index)=>index!==Number(button.dataset.removeRule))));
  form.querySelectorAll<HTMLSelectElement>('[name="ruleField"]').forEach((select,index)=>select.onchange=()=>{const rules=read().rules;rules[index]={field:select.value,operator:allowed(select.value)[0],value:booleanFields.includes(select.value)?"true":select.value==="lastPlayed"?"30":numericFields.includes(select.value)?"0":""};draw(rules);form.querySelectorAll<HTMLElement>('[name="ruleValue"]')[index]?.focus();});
  createIcons({icons});preview();
 };
 draw(initial.rules);form.oninput=preview;
 form.querySelector<HTMLButtonElement>("#add-smart-rule")!.onclick=()=>{const rules=read().rules;if(rules.length<20)draw([...rules,{field:"genre",operator:"contains",value:""}]);};
 form.onsubmit=event=>{
  event.preventDefault();const name=String(new FormData(form).get("name")||"").trim();if(!name)return;
  const updated:Playlist={id:playlist?.id||"",name,songs:[],smart:read()};const button=form.querySelector<HTMLButtonElement>('[type="submit"]')!;button.disabled=true;
  void(async()=>{try{const saved=demo?{...updated,id:updated.id||crypto.randomUUID()}:await Service.saveSmartPlaylist(updated);state.playlists=[...state.playlists.filter(item=>item.id!==saved.id),saved];closeModal();await navigate(`playlist:${saved.id}`);}catch(error){form.querySelector(".form-error")!.textContent=String(error);button.disabled=false;}})();
 };
}

const searchFields={library:"All categories",artist:"Artist",album:"Album",composer:"Composer",genre:"Genre",title:"Title",playlist:"Playlists",page:"Current view"};
function matches(value?:string) {return (value||"").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());}
function globalSearch() {return !!search.trim()&&searchScope!=="page";}
function queryMatches(song:Song) {
 const values={artist:[song.artist,song.albumArtist],album:[song.album],genre:[song.genre],title:[song.title],composer:[song.composer]};
 if(searchScope==="playlist")return false;
 if(searchScope==="page"&&isFolder(view)&&matches(directory.names.get(song.id)))return true;
 if(searchScope==="page"&&view==="composers")return matches(song.composer);
 if(searchScope==="page"&&view==="artists")return matches(song.artist);
 if(searchScope==="page"&&view==="albums")return matches(song.album);
 return (searchScope==="library"||searchScope==="page"?Object.values(values).flat():values[searchScope]).some(matches);
}
function layoutKey() {
 if(globalSearch())return "search";
 const family=familyRoute(view);
 if(family)return family.album!==undefined?"album":family.artist===undefined?"artists":"albums";
 if(isFolder(view))return "folders";
 if(["albums","artists","composers","playlists","server-playlists","shared","genres","library","favorites","songs","local","downloads","history","mixes","podcasts"].includes(view))return view;
 return /^(artist|composer|album|genre|playlist|server-playlist):/.test(view)?view.split(":")[0]:"";
}
function artworkMode(){
 const key=layoutKey();
 if(!key)return false;
 return (state.settings["layout."+key]||(["library","albums","genres","playlists","server-playlists","search","mixes","podcasts"].includes(key)?"artwork":"list"))==="artwork";
}
function groupSongs(items:Song[],key:(song:Song)=>string){
 const groups=new Map<string,Song[]>();
 for(const song of items){
  const id=key(song);
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id)!.push(song);
 }
 return groups;
}

const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:"base"});
let directory:ReturnType<typeof localDirectory>={files:[],children:[],names:new Map()};
let remoteEntries:FolderEntry[]|null=null;

function songRating(id:string){return state.stats[id]?.rating||0;}
function libraryDashboard(){return view==="library"&&!search&&(!stationActive()||!ratings.size);}
const collectionKeys:Record<string,(song:Song)=>string>={
 albums:albumID,artists:s=>s.artist||"",composers:s=>s.composer||"",genres:s=>s.genre||""
};
// Shortcuts are scoped to a music source and kept on this device.
type StationPin={target:string;name:string};
const pinCache=new Map<string,StationPin[]>();
function pins(){
 if(!pinCache.has(source)){
  let entries:StationPin[]=[];
  try{
   const stored=JSON.parse(localStorage.getItem("synomusic.pins."+source)||"[]");
   if(!demo&&Array.isArray(stored))entries=stored.filter(p=>typeof p?.name==="string"&&typeof p.target==="string");
  }catch{ /* Ignore unavailable local storage. */ }
  pinCache.set(source,entries);
 }
 return pinCache.get(source)!;
}
function savePins(entries:StationPin[]){
 if(!demo)localStorage.setItem("synomusic.pins."+source,JSON.stringify(entries));
 pinCache.set(source,entries);
 render();
}
function selectedPins():StationPin[]{
 if(isFolder(view)){
  const current=trail(view).at(-1);
  return current?[{target:view,name:current.name}]:[];
 }
 if(!collectionKeys[view]||!selected.size)return [];
 const items=new Map<string,StationPin>();
 for(const song of shownSongs){
  if(!selected.has(song.id))continue;
  const key=collectionKeys[view](song);
  const target=view.slice(0,-1)+":"+key;
  const name=view==="albums"?song.album||song.title:key||t(view==="composers"?"Unknown composer":"Unknown artist");
  items.set(target,{target,name});
 }
 return [...items.values()];
}
let selectionGroups:Map<string,Song[]>|undefined;
const collectionTracks=new WeakMap<HTMLInputElement,Song[]>();
function syncCollectionBox(box:HTMLInputElement,tracks:Song[]){
 box.checked=tracks.every(song=>selected.has(song.id));
 box.indeterminate=!box.checked&&tracks.some(song=>selected.has(song.id));
}
function bindCollectionSelection(root:HTMLElement=app){
 const family=familyRoute(view);
 const scoped=family&&family.album===undefined;
 const key=scoped?layoutKey():libraryDashboard()?"albums":view;
 if(!stationActive()||globalSearch()||!collectionKeys[key])return;
 const groups=selectionGroups??=groupSongs(shownSongs,collectionKeys[key]);
 const prefix=scoped?view+":":key.slice(0,-1)+":";
 root.querySelectorAll<HTMLButtonElement>(`.content button[data-view^="${prefix}"]:is(.album-card,.catalog-open)`).forEach(button=>{
  const id=button.dataset.view!.slice(prefix.length);
  const tracks=groups.get(scoped&&key==="artists"?decodeURIComponent(id):id);
  if(!tracks?.length)return;
  const box=document.createElement("input");
  box.type="checkbox";
  box.className="album-select";
  box.setAttribute("aria-label",t("Select tracks")+" · "+(button.getAttribute("aria-label")||button.querySelector("strong")?.textContent||tracks[0].title));
  collectionTracks.set(box,tracks);
  syncCollectionBox(box,tracks);
  if(button.classList.contains("album-card")){
   const tile=document.createElement("div");
   tile.className="album-choice";
   button.replaceWith(tile);
   tile.append(button);
  }
  button.after(box);
  button.oncontextmenu=e=>{
   e.preventDefault();
   if(!box.checked){
    selected.clear();
    tracks.forEach(song=>selected.add(song.id));
    syncStationSelection();
   }
   openRowMenu(e);
  };
  box.onchange=()=>{
   for(const song of tracks){
    if(box.checked)selected.add(song.id);else selected.delete(song.id);
   }
   syncStationSelection();
  };
 });
}
// Keep the virtual list, artwork, focus and both scroll offsets intact.
// Only the action menu has commands that change with the selection.
function syncStationSelection(){
 if(stationQueue()){
  app.querySelectorAll<HTMLElement>("[data-queue-index]").forEach(row=>
   row.classList.toggle("queue-selected",Number(row.dataset.queueIndex)===queueSelection));
 }else{
  app.querySelectorAll<HTMLInputElement>("[data-select]").forEach(box=>{
   const checked=selected.has(box.dataset.select!);
   if(box.checked!==checked)box.checked=checked;
  });
  app.querySelectorAll<HTMLInputElement>(".album-select").forEach(box=>{
   const tracks=collectionTracks.get(box);
   if(tracks)syncCollectionBox(box,tracks);
  });
  app.querySelectorAll<HTMLInputElement>("[data-select-all]").forEach(syncSelectAll);
  app.querySelectorAll<HTMLElement>(".selection-count").forEach(count=>count.textContent=selected.size?`${selected.size} ${t("Selected")}`:"");
  app.querySelectorAll<HTMLElement>('[data-action="clear-selection"]').forEach(button=>button.hidden=!selected.size);
 }
 const old=app.querySelector(".music-actions .action-menu");
 if(!old)return;
 const template=document.createElement("template");
 template.innerHTML=stationView(stationContext()).actionMenu();
 const menu=template.content.firstElementChild as HTMLDetailsElement;
 old.replaceWith(menu);
 bindActions(menu);
 bindPlaylistTargets(menu);
 bindStationTrackMenus(menu);
}
function syncSelectAll(all:HTMLInputElement){
 all.checked=shownSongs.length>0&&selected.size===shownSongs.length;
 all.indeterminate=selected.size>0&&!all.checked;
}

let lastRowClick={key:"",time:0},rangeStart="";
function secondClick(e:MouseEvent,key:string){
 const now=performance.now();
 const double=!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&lastRowClick.key===key&&(e.detail===2||now-lastRowClick.time<400);
 lastRowClick={key:double||e.shiftKey||e.ctrlKey||e.metaKey?"":key,time:now};
 return double;
}
function openRowMenu(e:MouseEvent){
 const menu=app.querySelector<HTMLDetailsElement>(".action-menu");
 if(!menu)return;
 menu.dataset.x=String(e.clientX);
 menu.dataset.y=String(e.clientY);
 menu.open=true;
 menu.querySelector("summary")!.focus({preventScroll:true});
}
function bindStationRows(root:ParentNode){
 if(!stationActive()||stationQueue())return;
 const table=app.querySelector<HTMLElement>('.song-table[data-columns="track"]');
 if(!table)return;
 const head=table.querySelector(".table-header > .station-track-check");
 if(root===document&&head&&!libraryDashboard()){
  const all=document.createElement("input");
  all.type="checkbox";
  all.setAttribute("aria-label",t("Select all"));
  all.dataset.selectAll="";
  syncSelectAll(all);
  all.onchange=()=>void action(all.checked?"select-all":"clear-selection");
  head.replaceChildren(all);
 }
 root.querySelectorAll<HTMLElement>("[data-song-id]").forEach(row=>{
  const id=row.dataset.songId!;
  const select=(e:MouseEvent)=>{
   const target=e.target as HTMLElement;
   const context=e.type==="contextmenu";
   if(!context&&table.classList.contains("track-tiles"))return;
   if(target.closest(".track-number,.station-track-check,.station-control-slot,.song-actions")||(!context&&(!e.detail||target.closest("img,.album-text"))))return;
   e.preventDefault();e.stopPropagation();
   if(context&&selected.has(id)){openRowMenu(e);return;}
   if(!context&&secondClick(e,view+":"+id)){
    const list=libraryDashboard()?favoriteSongs():shownSongs;
    void run(()=>playList(list,false,list.findIndex(song=>song.id===id)));
    return;
   }
   const toggle=e.metaKey||e.ctrlKey;
   const from=e.shiftKey?shownSongs.findIndex(song=>song.id===rangeStart):-1;
   if(!toggle)selected.clear();
   if(from>=0){
    const to=shownSongs.findIndex(song=>song.id===id);
    shownSongs.slice(Math.min(from,to),Math.max(from,to)+1).forEach(song=>selected.add(song.id));
   }else{
    rangeStart=id;
    if(toggle&&selected.has(id))selected.delete(id);else selected.add(id);
   }
   syncStationSelection();
   if(context)openRowMenu(e);
  };
  row.addEventListener("click",select,true);
  row.oncontextmenu=select;
 });
}
function stationQueue(){return panel==="queue"&&stationActive();}
function actionTracks():Song[]{
 if(stationQueue())return queue[queueSelection]?[queue[queueSelection]]:[];
 if(selected.size){
  const tracks=shownSongs.filter(song=>selected.has(song.id));
  if(!globalSearch()&&(libraryDashboard()||view==="albums")){
   const groups=groupSongs(tracks,albumID);
   return [...groups.values()].flatMap(album=>album.sort((a,b)=>(a.discNumber||0)-(b.discNumber||0)||(a.trackNumber||0)-(b.trackNumber||0)));
  }
  return tracks;
 }
 return [];
}
async function selectionAction(name:string){
 const list=actionTracks();
 if(stationQueue()){
  if(name==="selection-play")return play(queueSelection<0?Math.max(0,current):queueSelection);
  if(name==="selection-playlist"&&!list.length)return playlistModal(queue,true);
  if(["selection-remove","selection-up","selection-down"].includes(name))return editQueue(queueSelection,name.slice(10));
 }
 if(!list.length)return;
 if(name==="selection-search"&&list.length===1){
  const q=encodeURIComponent([list[0].artist,list[0].title].filter(Boolean).join(" "));
  const url=`https://www.google.com/search?q=${q}`;
  if(demo)window.open(url,"_blank","noopener,noreferrer");
  else await Service.openLink(url);
  return;
 }
 if(name==="selection-play")return playList(list);
 if(name==="selection-next"||name==="selection-last")return enqueue(list,name==="selection-next");
 if(name==="selection-info"&&list.length===1)return trackInfo(list[0]);
 if(name==="selection-playlist")return playlistModal(list,true);
 if(name==="selection-download")return downloadTracks(list);
 if(name.startsWith("selection-rate-"))await applyRating(list,Number(name.slice(-1)));
}
async function applyRating(list:Song[],rating:number){
 const servers=new Set(state.profiles.filter(p=>p.providerType==="synologyAudioStation").map(p=>p.id));
 const local:string[]=[],remote:string[]=[];
 for(const song of new Map(list.map(song=>[song.id,song])).values()){
  const sync=stationActive()&&!demo&&state.settings.stationRatings==="true"&&servers.has(song.profileID);
  (sync?remote:local).push(song.id);
 }
 if(remote.length>1&&!confirm(`${t("Save ratings to Audio Station")} · ${remote.length} ${t("Tracks")}?`))return;
 function update(ids:string[],ratingOrigin:string){
  for(const id of ids){
   const stats=state.stats[id]||{playCount:0,lastPlayed:0};
   importedRatings.delete(id);
   state.stats[id]={...stats,rating,ratingOrigin};
  }
 }
 try{
  if(remote.length){
   const count=await Service.setStationRatings(remote,rating);
   update(remote.slice(0,count),"station");
   if(count<remote.length)throw new Error(`Audio Station · ${t("Rating")} ${count}/${remote.length}`);
  }
  if(local.length){
   if(!demo)await Service.rateSongs(local,rating);
   update(local,"local");
  }
 }finally{render();}
}
function downloadTracks(list:Song[]){
 const pending=new Set([activeDownload,...downloadJobs,...cachedSongs.map(item=>item.id)]);
 for(const song of list){
  if(["local","radio","podcast"].includes(song.profileID)||pending.has(song.id))continue;
  downloadJobs.push(song.id);
  pending.add(song.id);
 }
 void processDownloads();
}

// Library arrays are replaced on refresh. Avoid counting every album on each selection.
const sourceCounts=new WeakMap<Song[],Record<string,number>>();

/** 绘制完整桌面布局，播放器媒体对象独立于 DOM 保存。 */
let underQueueScroll=0;
let refreshLists=()=>{};
function contentScroll(){return app.querySelector(".content")?.scrollTop||0;}
function restoreScroll(top:number){
 app.querySelector(".content")?.scrollTo({top,behavior:"instant"});
 refreshLists();
}
function bindCovers(root:ParentNode){
 root.querySelectorAll<HTMLImageElement>("img[data-cover]").forEach(img=>img.addEventListener("error",()=>{img.src=artwork(img.dataset.cover||"SynoMusic");},{once:true}));
}
function viewContext() {
 return {songs, view, cachedSongs, radioSongs, episodeSongs, favoriteSongs, state, source, albumID,
  serverPlaylistSongs, builtInMixSongs, search, searchScope, builtInMixes, serverPlaylistName,
  serverPlaylists, shows, icon, h, selected, compactEmpty, shownSongs, uniqueAlbums, onlineKeyword,
  busy, error, onlineError, cover, queue, current, audio, duration, collectionShortcuts,
  activeDownload, downloadJobs, panel, tool, lyricToolbar, lyricContent, collectionDuration,
  settings, platform, miniPinned, backStack, forwardStack, player, collectionHeader, favoritesContent,
  page, pageSize, queuePage};
}
export type ViewContext = ReturnType<typeof viewContext>;
function stationContext(){
 return {...viewContext(), customTrackOrder, artworkMode, globalSearch, familyRoute, groupSongs, collator,
  orderSongs, libraryDashboard, customSort, searchFields, layoutKey, songRating, directory,
  pins, sourceCounts, nav, stationTitles, serverGenres, genreMembers, matches, title, expanded:rendered.expanded,
  miniMode, ratings, collectionKeys, selectedPins, stationQueue, mediaURL, actionTracks,
  queueSelection, loadingTrack, repeat, shuffle, nowPlaying, expandedPlayer, resumePosition};
}
export type StationContext = ReturnType<typeof stationContext>;

function render(): void {
 resetLists();
 selectionGroups=undefined;
 const oldQueue=app.querySelector<HTMLElement>(".queue-list");
 const queueTop=oldQueue?.scrollTop||0;
 document.querySelectorAll(".artwork-flight").forEach(node=>node.remove());
 const previous=rendered;
 const modalRoot=document.querySelector<HTMLElement>("#modal-root"),modalOpen=!!modalRoot?.querySelector(".modal-backdrop:not([inert])"),focused=document.activeElement as HTMLElement;
 const trackScroll=app.querySelector('.track-list[data-columns="track"]')?.scrollLeft||0;
 const genreScroll=app.querySelector(".station-genres")?.scrollLeft||0;
 const navigationScroll=document.querySelector(".sidebar nav")?.scrollTop||0;
 const station=stationActive();
 shownSongs=station?stationSongs():upstreamView(viewContext()).visibleSongs();const visibleIDs=new Set(shownSongs.map(song=>song.id));selected=new Set([...selected].filter(id=>visibleIDs.has(id)));
 if(!station){
  const count=view==="albums"?uniqueAlbums(shownSongs).length:shownSongs.length;
  page=Math.max(0,Math.min(page,Math.max(0,Math.ceil(count/pageSize)-1)));
 }
 const closingPlayer=previous.expanded&&!nowPlaying?document.querySelector<HTMLElement>(".expanded-player"):null;
 const closingPanel=previous.panel&&previous.panel!==panel?document.querySelector<HTMLElement>(".detail-panel"):null;
 const origin=previous.expanded!==nowPlaying?document.querySelector<HTMLImageElement>(previous.expanded?".expanded-cover>img":".now-cover"):null;
 const artworkOrigin=origin?{src:origin.currentSrc||origin.src,bounds:origin.getBoundingClientRect()}:null;
 if(closingPanel)closingPanel.style.width=`${closingPanel.offsetWidth}px`;
 const scroll=app.classList.contains("station-queue")?underQueueScroll:contentScroll();
 if(stationQueue())underQueueScroll=scroll;
 rendered={content:JSON.stringify(station?[source,view,busy,search,searchScope]:[source,view,page,busy,Boolean(search),searchScope]),panel,expanded:nowPlaying&&!!queue[current],song:queue[current]?.id||"",playing:!audio.paused};
 if(station){
  stationView(stationContext()).mount(app);
 }else{
  delete app.dataset.layout;
  app.innerHTML=upstreamView(viewContext()).html();
 }
 app.classList.toggle("station-queue",stationQueue());
 app.classList.toggle("player-expanded",rendered.expanded);
 app.classList.toggle("mini-mode",miniMode);
 app.dataset.playing=String(rendered.playing);
 app.querySelectorAll<HTMLElement>(".sidebar,.workspace").forEach(node=>node.inert=rendered.expanded||miniMode);
 if(modalOpen&&modalRoot){document.querySelector("#modal-root")!.replaceWith(modalRoot);setModalBackground(true);}
 createIcons({icons});bind();bindVisuals();bindLyricControls();refreshToolbar();
 document.querySelector(".sidebar nav")?.scrollTo(0,navigationScroll);
 if(modalOpen&&focused?.isConnected)focused.focus({preventScroll:true});
 if(station){
  if(genreScroll)app.querySelector(".station-genres")?.scrollTo(genreScroll,0);
  refreshLists=mountLists(app,node=>{
   node.querySelectorAll<HTMLElement>("i[data-lucide]").forEach(el=>el.dataset.listIcon=el.dataset.lucide);
   createIcons({icons,nameAttr:"data-list-icon"});
   node.querySelectorAll("[data-list-icon]").forEach(el=>el.removeAttribute("data-list-icon"));
   bindRowControls(node);bindStationTrackMenus(node);bindCovers(node);
   if(node.closest(".catalog-list,.album-grid"))bindCollectionSelection(node);
  });
  if(previous.content===rendered.content&&!stationQueue()){
   restoreScroll(scroll);
   if(trackScroll)app.querySelector('.track-list[data-columns="track"]')?.scrollTo(trackScroll,0);
  }
  const queueList=app.querySelector<HTMLElement>(".queue-list");
  if(queueList&&stationQueue()){
   queueList.scrollTop=oldQueue&&previous.song===rendered.song?queueTop:Math.max(0,current*56-queueList.clientHeight/2);
   refreshLists();
  }
  bindStationTrackMenus();
 }else if(previous.content===rendered.content)app.querySelector(".content")?.scrollTo(0,scroll);
 animateRender(previous,closingPlayer,closingPanel,artworkOrigin);
 bindCovers(document);
 updateProgress();
}
/** 使用局部过渡表现导航和播放器状态变化，普通数据刷新不重播整页动画。 */
function animateRender(previous:typeof rendered,closingPlayer:HTMLElement|null,closingPanel:HTMLElement|null,artworkOrigin:{src:string;bounds:DOMRect}|null): void {
 if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
 const easing="cubic-bezier(0.16, 1, 0.3, 1)";
 /** 播放短暂的合成层动画，完成后由浏览器释放效果。 */
 const enter=(selector:string,frames:Keyframe[],duration=280,delay=0):void=>{document.querySelector(selector)?.animate(frames,{duration,delay,easing,fill:"backwards"});};
 /** 保留正在退出的可视层，禁用交互并在动画结束后移除。 */
 const leave=(node:HTMLElement,host:Element,transform:string):void=>{
  node.inert=true;node.setAttribute("aria-hidden","true");node.classList.add("motion-exit");host.append(node);
  const animation=node.animate([{opacity:1,transform:"translateY(0)"},{opacity:0,transform}],{duration:220,easing:"cubic-bezier(0.4, 0, 1, 1)",fill:"forwards"});
  void animation.finished.finally(()=>node.remove()).catch(()=>{});
 };
 if(previous.content!==rendered.content&&!rendered.expanded){
  // A transformed parent moves fixed column menus while the page is entering.
  if(!stationActive()||!app.querySelector(".track-list"))enter(".content",[{opacity:.01,transform:"translateY(8px)"},{opacity:1,transform:"translateY(0)"}],240);
  document.querySelectorAll<HTMLElement>(".album-grid>.album-card,.album-grid>.album-choice,.artist-grid>.artist-card").forEach((node,i)=>{if(i<12)node.animate([{opacity:.01,transform:"translateY(8px)"},{opacity:1,transform:"translateY(0)"}],{duration:280,delay:Math.min(i,5)*20,easing,fill:"backwards"});});
 }
 if(rendered.panel&&previous.panel!==rendered.panel)enter(".detail-panel",[{opacity:.01,transform:"translateX(24px)"},{opacity:1,transform:"translateX(0)"}],320);
 if(closingPanel)leave(closingPanel,document.querySelector(".content-split")!,"translateX(24px)");
 if(rendered.expanded&&!previous.expanded){
  enter(".expanded-player",[{opacity:.01},{opacity:1}],440);
  enter(".expanded-metadata",[{opacity:.01,transform:"translateY(18px)"},{opacity:1,transform:"translateY(0)"}],520,100);
  enter(".expanded-lyrics",[{opacity:.01,transform:"translateY(20px)"},{opacity:1,transform:"translateY(0)"}],520,140);
 }
 if(closingPlayer)leave(closingPlayer,app,"translateY(32px)");
 if(artworkOrigin&&previous.expanded!==rendered.expanded){
  const target=document.querySelector<HTMLImageElement>(rendered.expanded?".expanded-cover>img":".now-cover");
  if(target){
   const from=artworkOrigin.bounds,to=target.getBoundingClientRect();
   const ghost=document.createElement("img");ghost.className="artwork-flight";ghost.src=artworkOrigin.src;ghost.alt="";ghost.setAttribute("aria-hidden","true");
   Object.assign(ghost.style,{left:`${from.left}px`,top:`${from.top}px`,width:`${from.width}px`,height:`${from.height}px`});
   document.body.append(ghost);target.style.opacity="0";
   const animation=ghost.animate([{transform:"translate(0,0) scale(1)"},{transform:`translate(${to.left-from.left}px,${to.top-from.top}px) scale(${to.width/from.width},${to.height/from.height})`}],{duration:560,easing,fill:"forwards"});
   void animation.finished.finally(()=>{target.style.opacity="";ghost.remove();}).catch(()=>{});
  }
 }
 if(previous.song&&previous.song!==rendered.song){
  enter(".now-playing>div",[{opacity:.01,transform:"translateY(5px)"},{opacity:1,transform:"translateY(0)"}]);
  if(rendered.expanded&&previous.expanded)enter(".expanded-art",[{opacity:.2,transform:"scale(.98)"},{opacity:1,transform:"scale(1)"}],360);
  if(rendered.expanded&&previous.expanded)enter(".expanded-player>.ambient-art",[{opacity:0},{opacity:1}],650);
 }
 if(previous.playing!==rendered.playing)enter(".play-button svg",[{opacity:.3,transform:"scale(.7)"},{opacity:1,transform:"scale(1)"}],200);
}

/** 封面以小幅透视响应指针；减少动态效果或触控设备使用静态封面。 */
function bindVisuals(): void {
 startSpectrum();
 const cover=document.querySelector<HTMLElement>(".expanded-cover");
 if(!cover||matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)").matches)return;
 cover.onpointermove=event=>{
  const rect=cover.getBoundingClientRect(),x=(event.clientX-rect.left)/rect.width-.5,y=(event.clientY-rect.top)/rect.height-.5;
  cover.style.setProperty("--tilt-x",`${-y*5}deg`);cover.style.setProperty("--tilt-y",`${x*5}deg`);
  cover.style.setProperty("--shine-x",`${x*12}%`);cover.style.setProperty("--shine-y",`${y*12}%`);
 };
 cover.onpointerleave=()=>{cover.style.setProperty("--tilt-x","0deg");cover.style.setProperty("--tilt-y","0deg");};
}
/** 首页以真实播放记录、资料库数量和封面组织内容，避免宣传横幅打断选歌。 */
let serverGenres:string[]|undefined;
const genreCovers=new Map<string,string>();
const genreMembers=new Map<string,Set<string>>();
const stockCovers=new Map<string,string>();
function familyRoute(route:string){
 if(!route.startsWith("family:"))return;
 const [encoded,artist,...rest]=route.slice(7).split(":");
 return {name:decodeURIComponent(encoded),artist:artist===undefined?undefined:decodeURIComponent(artist),album:rest.length?rest.join(":"):undefined};
}
function familyTracks(name:string,artist?:string,album?:string){
 const ids=genreMembers.get(name);
 return songs.filter(song=>{
  if(artist!==undefined&&(song.artist||"")!==artist)return false;
  if(album!==undefined&&albumID(song)!==album)return false;
  return ids?ids.has(song.id):stationGenreMatches(name,song.genre||"");
 });
}
async function loadFamily(profile:string,name:string,generation:number){
 if(genreMembers.has(name)||!serverGenres?.includes(name))return;
 try{
  const epoch=genreEpoch;
  const ids=await Service.stationGenreSongs(profile,name);
  if(epoch===genreEpoch&&stationActive()&&generation===loadGeneration&&source===profile)genreMembers.set(name,new Set(ids));
 }catch{ /* The view identifies the local fallback and allows refresh. */ }
}
async function loadStationGenres(profile:string,generation:number){
 if(!stationActive()||demo||state.profiles.find(p=>p.id===profile)?.providerType!=="synologyAudioStation")return;
 const epoch=++genreEpoch;
 const active=()=>epoch===genreEpoch&&stationActive()&&generation===loadGeneration&&source===profile;
 try{
  const names=await Service.stationGenres(profile);
  if(!active())return;
  serverGenres=names;
  const route=familyRoute(view);
  if(route)await loadFamily(profile,route.name,generation);
  if(!active())return;
  if((route&&familyRoute(view)?.name===route.name)||libraryDashboard())render();
  const remaining=[...names];
  async function worker(){
   while(active()&&remaining.length){
    const name=remaining.shift()!;
    try{
     const cover=await Service.stationGenreCover(profile,name);
     if(!active())return;
     genreCovers.set(name,cover);
     bindGenreArt();
    }catch{ /* Keep the verified offline cover, if available. */ }
   }
  }
  await Promise.all([worker(),worker(),worker()]);
 }catch{ /* Older servers may not implement list_default_genre. */ }
}
function bindGenreArt(){
 const grid=app.querySelector<HTMLElement>(".station-genres");
 if(!grid)return;
 grid.querySelectorAll<HTMLElement>("[data-genre-cover]").forEach(node=>{
  const name=node.dataset.genreCover!;
  const src=genreCovers.get(name)??stockCovers.get(name);
  if(!src)return;
  grid.classList.add("with-covers");
  const img=node.querySelector("img")??new Image();
  if(img.src!==src){img.alt="";img.src=src;node.replaceChildren(img);}
 });
}
async function loadStockCovers(){
 try{
  const images=await Service.cachedStationGenreCovers();
  for(const [name,src] of Object.entries(images))stockCovers.set(name,src);
  if(stationActive())bindGenreArt();
 }catch{ /* A new installation can show the category names on their own. */ }
}

/** 继续现有队列中的歌曲时保留顺序和进度，历史歌曲则使用当前资料库建立队列。 */
async function listenToSong(id: string): Promise<void> {
 const index=queue.findIndex(song=>song.id===id);
 if(index===current&&index>=0){await toggle();return;}
 if(index>=0){await play(index);return;}
 const list=shownSongs.some(song=>song.id===id)?shownSongs:state.history.filter(song=>song.id===id);
 const position=list.findIndex(song=>song.id===id);
 if(position>=0)await playList(list,false,position);
}
/** 缓存解析结果，进度更新只查找当前行，不反复解析整份歌词。 */
function lyricLines(): LyricLine[] {
 if(parsedLyricsText!==lyrics){parsedLyricsText=lyrics;parsedLyrics=parseLyrics(lyrics);}
 return parsedLyrics;
}
/** 请求歌词时显示加载与失败状态；暂停不会使有效响应失效，换歌会忽略过期响应。 */
function requestLyrics(force=false): void {
 const song=queue[current];if(!song||demo)return;
 if(!force&&lyricsSong===song.id&&(lyricsLoading||lyrics))return;
 const generation=++lyricRequest;lyricsSong=song.id;lyricsLoading=true;lyricsError="";refreshLyrics();
 void Service.lyrics(song.id).then(text=>{if(generation===lyricRequest&&queue[current]?.id===song.id)lyrics=text;}).catch(error=>{if(generation===lyricRequest)lyricsError=String(error);}).finally(()=>{if(generation===lyricRequest){lyricsLoading=false;refreshLyrics();}});
}
/** 歌词请求完成时只更新歌词区，保留正在进行的播放器展开动画。 */
function refreshLyrics(): void {
 document.querySelectorAll<HTMLElement>(".lyrics-content").forEach(container=>{
  container.innerHTML=lyricContent();container.dataset.active="";
  const toolbar=container.previousElementSibling;if(toolbar?.matches(".lyric-toolbar"))toolbar.outerHTML=lyricToolbar();
 });
 bindLyricControls();createIcons({icons});updateProgress();
}
/** 绑定歌词工具和时间跳转，手动滚动暂缓跟随，随后自动回到当前行。 */
function bindLyricControls():void {
 document.querySelectorAll<HTMLElement>(".lyric-toolbar [data-action],.lyrics-content [data-action]").forEach(node=>node.onclick=()=>void run(()=>action(node.dataset.action!)));
 document.querySelectorAll<HTMLElement>(".lyrics-content [data-seek]").forEach(node=>node.onclick=()=>{lyricScrollPausedUntil=0;seekPosition(Number(node.dataset.seek));});
 document.querySelectorAll<HTMLElement>(".lyrics-content").forEach(container=>{
  container.onwheel=()=>{lyricScrollPausedUntil=performance.now()+6000;container.dataset.following="false";};
  container.onkeydown=event=>{if(["PageUp","PageDown","Home","End","ArrowUp","ArrowDown"].includes(event.key)){lyricScrollPausedUntil=performance.now()+6000;container.dataset.following="false";}};
 });
}
/** 更新每个可见歌词视图的高亮和居中位置，仅滚动歌词容器，不移动播放器或整页。 */
function updateLyrics():void {
 if(panel!=="lyrics"&&!nowPlaying)return;
 const index=activeLyric(lyricLines(),(audio.src?audio.currentTime:resumePosition)+(Number(state.settings.lyricOffset)||0));
 const following=state.settings.lyricAutoScroll!=="false"&&performance.now()>=lyricScrollPausedUntil;
 document.querySelectorAll<HTMLElement>(".lyrics-content").forEach(container=>{
  const changed=container.dataset.active!==String(index),resuming=following&&container.dataset.following!=="true";
  container.dataset.active=String(index);container.dataset.following=String(following);
  container.querySelectorAll<HTMLElement>("[data-lyric-index]").forEach(line=>{
   const active=Number(line.dataset.lyricIndex)===index;
   line.classList.toggle("current",active);line.classList.toggle("past",Number(line.dataset.lyricIndex)<index);
   if(active)line.setAttribute("aria-current","true");else line.removeAttribute("aria-current");
   if(active&&following&&(changed||resuming)){
    const top=container.scrollTop+line.getBoundingClientRect().top-container.getBoundingClientRect().top-container.clientHeight/2+line.clientHeight/2;
    container.scrollTo({top:Math.max(0,top),behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
   }
  });
 });
}
/** 集中保存歌词字号、时间偏移、自动跟随和在线补全偏好。 */
function lyricSettings():void {
 modal(`<h2>${t("Lyric settings")}</h2><form id="lyric-settings"><label>${t("Text size")}<input name="lyricSize" type="number" min="14" max="42" value="${Number(state.settings.lyricSize)||24}" required></label><label>${t("Lyric offset")} (s)<input name="lyricOffset" type="number" min="-60" max="60" step="0.1" value="${Number(state.settings.lyricOffset)||0}" required></label><p class="audio-note muted">${t("Positive offset shows lyrics earlier.")}</p><label class="checkbox-label"><input name="lyricAutoScroll" type="checkbox" ${state.settings.lyricAutoScroll!=="false"?"checked":""}>${t("Follow lyrics")}</label><label class="checkbox-label"><input name="onlineLyrics" type="checkbox" ${state.settings.onlineLyrics!=="false"?"checked":""}>${t("Find online lyrics")}</label><p class="audio-note muted">${t("When lyrics are missing, send song title, artist, album and duration to LRCLIB. Server credentials are never shared.")}</p><div class="actions"><button class="button primary" type="submit">${t("Save")}</button><button class="button" type="button" data-action="close-modal">${t("Cancel")}</button></div></form>`);
 document.querySelector<HTMLFormElement>("#lyric-settings")!.onsubmit=event=>{event.preventDefault();void run(async()=>{
  const data=new FormData(event.currentTarget as HTMLFormElement),previous=state.settings.onlineLyrics;
  state.settings.lyricSize=String(Math.min(42,Math.max(14,Number(data.get("lyricSize"))||24)));state.settings.lyricOffset=String(Math.min(60,Math.max(-60,Number(data.get("lyricOffset"))||0)));
  for(const key of ["lyricAutoScroll","onlineLyrics"])state.settings[key]=String(data.has(key));
  if(!demo)await Service.saveSettings(state.settings);lyricScrollPausedUntil=0;closeModal();render();if(previous!==state.settings.onlineLyrics)requestLyrics(true);
 });};
}
/** 绘制常驻播放器，切页时保持播放位置与队列。 */
function player(): string {
 const song=queue[current],position=song?(audio.src?audio.currentTime:resumePosition):0;
 const total=song?(Number.isFinite(audio.duration)?audio.duration:song.duration):0;
 return `${nowPlaying?expandedPlayer():""}<footer class="player-bar">
  <div class="now-playing">${song?`<button class="cover-expand" data-action="now-playing" aria-label="${h(t("Now playing"))}"><img class="now-cover" src="${h(cover(song))}" data-cover="${h(song.album)}" alt=""></button><div class="now-playing-copy"><strong>${h(song.title)}</strong><span>${h(song.artist)}</span></div><button class="icon-button ${state.favorites.includes(song.id)?"hearted":""}" data-favorite="${h(song.id)}" aria-pressed="${state.favorites.includes(song.id)}" aria-label="${h(t(state.favorites.includes(song.id)?"Unlike song":"Like song"))}">${icon("heart")}</button>`:`<div class="now-placeholder" aria-hidden="true">${icon("music-2")}</div><div class="now-playing-copy"><strong>${stationActive()?"Syno Music":"SynoMusic"}</strong><span>${t("Ready to listen")}</span></div>`}</div>
  <div class="transport"><div class="transport-buttons">${tool("shuffle","shuffle","Shuffle",shuffle)}${tool("previous","skip-back","Previous track",false,!song)}<button class="play-button ${loadingTrack?"is-loading":""}" data-action="toggle" ${song||shownSongs.length?"":"disabled"} aria-label="${h(t(loadingTrack?"Cancel":audio.paused?"Play":"Pause"))}">${icon(loadingTrack?"loader-circle":audio.paused?"play":"pause")}</button>${tool("next","skip-forward","Next track",false,!song)}${tool("repeat",repeat==="one"?"repeat-1":"repeat",repeat==="one"?"Repeat one":repeat==="all"?"Repeat all":"Repeat off",repeat!=="off")}</div><div class="timeline"><span id="position">${duration(position)}</span><input id="progress" type="range" min="0" max="${total>0?total:1}" step="0.1" value="${position}" ${!song||song.profileID==="radio"?"disabled":""} aria-label="${h(t("Playback position"))}"><span id="duration">${song?.profileID==="radio"?t("Live"):duration(total)}</span></div></div>
  <div class="player-tools"><div class="player-tool-group" role="group" aria-label="${h(t("Audio controls"))}">${tool("audio-settings","sliders-horizontal","Audio settings")}${platform==="darwin"?tool("airplay","airplay","Audio output"):""}</div><div class="volume-control ${audio.muted?"is-muted":""}" role="group" aria-label="${h(t("Volume"))}"><button class="icon-button volume-button" data-action="mute" title="${h(t(audio.muted?"Unmute":"Mute"))}" aria-label="${h(t(audio.muted?"Unmute":"Mute"))}" aria-pressed="${audio.muted}">${icon(audio.muted?"volume-x":"volume-2")}</button><input id="volume" type="range" min="0" max="1" step="0.01" value="${audio.volume}" style="--volume:${audio.volume*100}%" aria-label="${h(t("Volume"))}"></div><div class="player-tool-group" role="group" aria-label="${h(t("Player views"))}">${tool("lyrics","captions","Lyrics",panel==="lyrics")}${tool("queue","list-music","Queue",panel==="queue")}${tool("now-playing",nowPlaying?"minimize-2":"maximize-2","Now playing",nowPlaying,!song)}</div></div>
 </footer>`;
}
/** 皮肤缩略图与实际窗口共用配色，原生单选框支持键盘切换和辅助阅读。 */
function skinSettings():string {
 return `<section class="skin-settings" aria-labelledby="skins-heading"><div class="skin-settings-heading"><div><h2 id="skins-heading">${t("Appearance & skins")}</h2><p>${t("Choose your atmosphere. Every skin supports light and dark appearance.")}</p></div><label>${t("Appearance")}<select data-setting="appearance">${["system","light","dark"].map(value=>`<option value="${value}" ${(state.settings.appearance||"system")===value?"selected":""}>${t(value[0].toUpperCase()+value.slice(1))}</option>`).join("")}</select></label></div><div class="skin-grid" role="group" aria-label="${h(t("Skins"))}">${skins.map(skin=>`<label class="skin-card"><input type="radio" name="skin" value="${skin.id}" ${selectedSkin(state.settings.skin).id===skin.id?"checked":""} aria-label="${h(t(skin.name))}"><span class="skin-preview" data-skin-preview="${skin.id}" style="${skinPreviewStyle(skin,state.settings.appearance)}" aria-hidden="true"><span class="skin-preview-titlebar"><i></i><i></i><i></i></span><span class="skin-preview-sidebar"><i></i><i></i><i></i><i></i></span><span class="skin-preview-main"><span class="skin-preview-art"></span><i></i><i></i><i></i></span><span class="skin-preview-player"><i></i><i></i><i></i></span></span><span class="skin-caption"><span><strong>${t(skin.name)}</strong><small>${t(skin.description)}</small></span>${icon("circle-check")}</span></label>`).join("")}</div><p class="skin-feedback" role="status">${t("Current skin")} · <span id="current-skin-name">${t(selectedSkin(state.settings.skin).name)}</span></p></section>`;
}
/** 绘制所有免费设置以及隐私与官方链接。 */
function settings(): string {
 const setting=(label:string,control:string)=>`<label class="setting-row"><span>${t(label)}</span>${control}</label>`;
 return `<div class="page-heading"><h1>${t("Settings")}</h1></div>${skinSettings()}<div class="settings-body"><h2>${t("General")}</h2>${setting("Language",`<select id="language">${languages.map(([code,name])=>`<option value="${code}" ${getLanguage()===code?"selected":""}>${name}</option>`).join("")}</select>`)}${stationActive()&&state.profiles.some(p=>p.providerType==="synologyAudioStation")?setting("Save ratings to Audio Station",`<input data-setting="stationRatings" type="checkbox" ${state.settings.stationRatings==="true"?"checked":""}>`):""}${setting("Close to tray",`<input data-setting="closeToTray" type="checkbox" ${state.settings.closeToTray!=="false"?"checked":""}>`)}<p class="setting-note">${t("Keep music playing when you close the window. Reopen it from the system tray or menu bar.")}</p><h2>${t("Playback")}</h2>${setting("Crossfade",`<select data-setting="crossfade"><option value="0">${t("Off")}</option>${[2,4,6,8].map(n=>`<option value="${n}" ${Number(state.settings.crossfade)===n?"selected":""}>${n} s</option>`).join("")}</select>`)}${setting("Audio settings",`<button class="button" data-action="audio-settings">${icon("sliders-horizontal")}${t("Customize audio")}</button>`)}${setting("Equalizer",`<select data-setting="equalizer">${["Flat","Bass","Acoustic","Vocal","Electronic","Custom"].map(v=>`<option ${(state.settings.equalizer||"Flat")===v?"selected":""}>${t(v)}</option>`).join("")}</select>`)}${setting("Sleep timer",`<select id="sleep"><option value="0" ${sleepDeadline?"":"selected"}>${t("Off")}</option>${[15,30,45,60,90].map(n=>`<option value="${n}" ${sleepDeadline&&sleepMinutes===n?"selected":""}>${n} ${t("minutes")}</option>`).join("")}</select>`)}${setting("Synced lyrics",`<button class="button" data-action="lyric-settings">${icon("captions")}${t("Lyric settings")}</button>`)}${setting("Lyric offset",`<input data-setting="lyricOffset" type="number" min="-60" max="60" step="0.5" value="${Number(state.settings.lyricOffset)||0}">`)}${setting("Text size",`<input data-setting="lyricSize" type="number" min="14" max="42" value="${Number(state.settings.lyricSize)||24}">`)}${platform==="darwin"&&cloudSupported?`<h2>iCloud</h2>${setting("iCloud sync",`<input data-setting="icloud" type="checkbox" ${state.settings.icloud==="true"?"checked":""}>`)}<div class="actions"><button class="button" data-action="sync-cloud" ${state.settings.icloud==="true"?"":"disabled"}>${icon("cloud")}${t("Sync now")}</button></div>${state.settings.lastCloudSync?`<p class="version-label">${h(new Date(state.settings.lastCloudSync).toLocaleString())}</p>`:""}`:""}<h2${stationActive()?' id="server-profiles"':""}>${t("Server profiles")}</h2>${state.profiles.map(p=>`<div class="setting-row"><span><strong>${h(p.name)}</strong><small>${h(p.providerType)} · ${h(p.host)}</small></span><button class="button subtle" data-edit-server="${h(p.id)}" aria-label="${h(t("Edit server"))}">${icon("pencil")}</button><button class="button subtle" data-remove-server="${h(p.id)}" aria-label="${h(t("Remove server"))}">${icon("trash-2")}</button></div>`).join("")}<div class="actions"><button class="button" data-action="server">${icon("plus")}${t("Add server")}</button><button class="button" data-action="export">${icon("upload")}${t("Export servers")}</button><button class="button" data-action="import-profiles">${icon("download")}${t("Import servers")}</button></div><div class="support-callout">${icon("heart")}<div><h3>${t("All features. Always free.")}</h3><p>${t("Support is optional. Music is for everyone.")}</p></div><button class="button" data-action="support">${t("View on iPhone")}${icon("arrow-up-right")}</button></div>${developerAppsSection()}<div class="legal-links">${[["Website","https://zanwingmak.github.io/SynoMusic/"],["Source code","https://github.com/ZanwingMak/SynoMusic"],["Privacy policy","https://zanwingmak.github.io/SynoMusic/privacy.html"],["Terms of use","https://zanwingmak.github.io/SynoMusic/terms.html"]].map(([text,url])=>`<button data-link="${url}">${t(text)}${icon("arrow-up-right")}</button>`).join("")}</div><p class="version-label">${stationActive()?"Syno Music":"SynoMusic"} for ${platform==="windows"?"Windows":"Mac"} · ${version}</p></div>`;
}
/** 播放登记过的歌曲，避免多个异步播放请求交错覆盖状态。 */
async function play(index: number, position=0, sequence=false): Promise<void> {
 if(!queue.length)return;lyrics="";lyricsLoading=false;lyricsError="";lyricsSong="";lyricRequest++;lyricScrollPausedUntil=0;abStart=null;abEnd=null;listenedSeconds=0;lastListenPosition=position;playCountRecorded=false;cancelTransition();current=(index+queue.length)%queue.length;queuePage=-1;const song=queue[current];const generation=playGeneration;if(!sequence)resetShuffle();
 if(demo){render();return;}
 loadingTrack=song.id;render();
 try{
 audio.pause();audio.removeAttribute("src");audio.load();resumePosition=position;
 await ensureSong(song);if(generation!==playGeneration)return;
 if(song.duration>0&&position>=song.duration-1)position=0;
 if(position>0)audio.addEventListener("loadedmetadata",()=>{if(generation===playGeneration)audio.currentTime=position;},{once:true});
 resumePosition=0;audio.src=mediaURL(`music://localhost/stream/${encodeURIComponent(song.id)}`);audio.volume=Math.min(1,Math.max(0,Number(state.settings.volume??"0.7")||0));
 lyrics="";
 applyEQ();applyPlaybackSpeed();
 await effects.resume();if(generation!==playGeneration)return;
 requestLyrics();await audio.play();if(generation!==playGeneration)return;
 if(Number.isFinite(audio.duration)&&audio.duration>0)song.duration=audio.duration;
 await Service.recordPlay(song);state.history=[song,...state.history.filter(s=>s.id!==song.id)].slice(0,500);syncNowPlaying();render();
 }catch(error){if(generation!==playGeneration)return;audio.pause();throw error;}finally{if(generation===playGeneration){loadingTrack="";render();}}
}
/** 重建本轮随机候选，保证一轮内不会重复播放同一歌曲。 */
function resetShuffle(): void { shuffleRemaining=[...new Set(queue.filter((_,i)=>i!==current).map(song=>song.id))];shuffleHistory=[]; }
/** Stop streaming and rewind while keeping the current queue. */
function stopPlayback(): void {
 cancelTransition();
 audio.pause();
 audio.removeAttribute("src");
 audio.load();
 resumePosition=lastListenPosition=listenedSeconds=0;
 abStart=abEnd=null;
 syncNowPlaying();
 render();
}
/** 停止所有音频通道并更新系统状态，适用于暂停、队列结束和睡眠计时。 */
function pausePlayback(): void { cancelTransition();audio.pause();syncNowPlaying();render(); }
/** 根据实际播放历史返回上一首，已播放超过三秒时优先回到曲首。 */
async function previousTrack(): Promise<void> {
 if((audio.src?audio.currentTime:resumePosition)>3){seekPosition(0);return;}
 const previous=shuffle?shuffleHistory.pop():undefined;
 if(shuffle&&!previous){seekPosition(0);return;}
 const index=previous?queue.findIndex(song=>song.id===previous):Math.max(0,current-1);
 if(shuffle&&queue[current])shuffleRemaining.unshift(queue[current].id);
 await play(Math.max(0,index),0,true);
}
/** 按当前列表开始顺序或随机播放。 */
async function playList(list: Song[],random=false,index=0): Promise<void> { if(!list.length)return;const replacement=random?randomizedSongs(list):[...list];await archiveQueue(replacement);shuffle=random;queue=replacement;queueTitle=title();await play(Math.max(0,index));savePlayback(); }
/** 播放或暂停，不改变队列位置。 */
async function toggle(): Promise<void> { if(!queue[current]){await playList(shownSongs);return;}if(demo)return;if(loadingTrack){pausePlayback();return;}if(audio.paused){if(!audio.src){await play(current,resumePosition);return;}const generation=playGeneration;await effects.resume();if(generation!==playGeneration)return;await audio.play();}else {cancelTransition();audio.pause();}syncNowPlaying();render(); }
/** 播放下一首，列表结束后根据循环设置决定是否停止。 */
async function next(): Promise<void> {
 if(!queue.length)return;
 if(shuffle){
  shuffleRemaining=shuffleRemaining.filter(id=>id!==queue[current]?.id&&queue.some(song=>song.id===id));
  if(!shuffleRemaining.length){if(repeat!=="all"){pausePlayback();return;}resetShuffle();}
  if(!shuffleRemaining.length){await play(current,0,true);return;}
  const [id]=shuffleRemaining.splice(Math.floor(Math.random()*shuffleRemaining.length),1);shuffleHistory.push(queue[current].id);
  await play(queue.findIndex(song=>song.id===id),0,true);return;
 }
 if(current+1>=queue.length&&repeat!=="all"){pausePlayback();return;}
 await play(current+1,0,true);
}
/** 跳转播放位置，同时允许在恢复后的暂停状态预设起播点。 */
function seekPosition(position:number): void { if(!Number.isFinite(position)||position<0||!queue[current]||queue[current].profileID==="radio")return;const end=Number.isFinite(audio.duration)?audio.duration:queue[current].duration;position=end>0?Math.min(position,end):position;if(crossfading)cancelTransition();lastListenPosition=position;if(audio.src)audio.currentTime=position;else resumePosition=position;syncNowPlaying();updateProgress(); }
/** 展开专辑封面和同步歌词，继续使用底部同一套播放控件。 */
function expandedPlayer(): string {
 const song=queue[current];if(!song)return "";
 const quality=[song.codec?.toUpperCase(),song.sampleRate?`${song.sampleRate/1000} kHz`:"",song.bitrate?`${Math.round(song.bitrate/1000)} kbps`:""].filter(Boolean);
 const gain=state.settings.replayGain==="album"?song.albumGain??song.trackGain:state.settings.replayGain==="track"?song.trackGain:undefined;if(gain!==undefined)quality.push(`ReplayGain ${gain>=0?"+":""}${gain.toFixed(1)} dB`);
 const upcoming=queue.slice(current+1,current+3);
 return `<section class="expanded-player" aria-label="${h(t("Now playing"))}">${ambientArtwork(song)}<header class="expanded-heading"><span class="expanded-status">${playbackIndicator()}${t("Now playing")}</span><span class="expanded-wordmark">SYNO / MUSIC</span>${tool("now-playing","chevron-down","Close")}</header><div class="expanded-content"><div class="expanded-art"><div class="expanded-cover"><img src="${h(cover(song))}" data-cover="${h(song.album)}" alt="${h(song.album)}"><span class="cover-sheen" aria-hidden="true"></span></div><div class="expanded-metadata"><div class="expanded-track-heading"><h1>${h(song.title)}</h1><button class="icon-button ${state.favorites.includes(song.id)?"hearted":""}" data-favorite="${h(song.id)}" aria-pressed="${state.favorites.includes(song.id)}" aria-label="${h(t(state.favorites.includes(song.id)?"Unlike song":"Like song"))}">${icon("heart")}</button></div><button class="text-link" data-view="artist:${h(song.artist)}" data-song-source="${h(song.profileID)}" ${!song.artist||["radio","podcast"].includes(song.profileID)?"disabled":""}>${h(song.artist)}</button><p class="expanded-album">${h(song.album)}</p><div class="quality-tags"><button class="quality-control ${abStart!==null?"active":""}" data-action="ab-loop" title="${h(t("A–B repeat"))}">${abStart===null?"A–B":abEnd===null?`A ${duration(abStart)} → B`:`${duration(abStart)} – ${duration(abEnd)}`}</button><span>${icon("audio-lines")}${h(quality.shift()||t("Original quality"))}</span>${quality.map(label=>`<span>${h(label)}</span>`).join("")}</div><canvas class="audio-spectrum" width="640" height="80" aria-hidden="true" ${state.settings.visualizer==="true"?"":"hidden"}></canvas></div></div><div class="expanded-right"><div class="expanded-lyrics">${lyricToolbar()}<div class="lyrics-content" style="--lyric-size:${Number(state.settings.lyricSize)||24}px">${lyricContent()}</div></div>${upcoming.length?`<section class="stage-queue"><div class="stage-queue-heading"><span>${t("Queue")} <small>${queue.length}</small></span><button class="icon-button" data-action="queue" aria-label="${h(t("Queue"))}">${icon("arrow-up-right")}</button></div>${upcoming.map((item,index)=>`<button class="stage-queue-item" data-queue-index="${current+index+1}"><img src="${h(cover(item))}" data-cover="${h(item.album)}" alt=""><span><strong>${h(item.title)}</strong><small>${h(item.artist)}</small></span><span>${duration(item.duration)}</span>${icon("play")}</button>`).join("")}</section>`:""}</div></div></section>`;
}

/** 更新系统媒体中心，调用只在播放状态变化时触发。 */
function syncNowPlaying(): void { app.dataset.playing=String(!audio.paused);savePlayback();const song=queue[current];if(!demo)void Service.updateNowPlaying(song?{...song,duration:Number.isFinite(audio.duration)?audio.duration:song.duration}:{id:""} as Song,!audio.paused,audio.src?audio.currentTime:resumePosition,audio.playbackRate).catch(()=>{}); }
/** 更新进度与歌词高亮，避免每秒重建界面或中断输入。 */
function updateProgress(): void {
 if(!audio.paused&&performance.now()-lastPlaybackSave>5000){lastPlaybackSave=performance.now();savePlayback();}
 const progress=document.querySelector<HTMLInputElement>("#progress");if(progress){progress.max=String(Number.isFinite(audio.duration)?audio.duration:queue[current]?.duration||1);progress.value=String(audio.src?audio.currentTime:resumePosition);progress.style.setProperty("--progress",`${Number(progress.value)/Number(progress.max)*100||0}%`);}
 const position=document.querySelector("#position");if(position)position.textContent=duration(audio.src?audio.currentTime:resumePosition);const end=document.querySelector("#duration");if(end)end.textContent=queue[current]?.profileID==="radio"?t("Live"):duration(audio.duration||queue[current]?.duration||0);
 updateLyrics();
}
/** 将单首或批量选择的歌曲加入用户选定的歌单。 */
function playlistModal(items:Song[],createNew=false):void {
 const targets=state.playlists.filter(playlist=>!playlist.smart);
 modal(`<h2>${t(createNew?"Create playlist":"Add to playlist")}</h2><form id="add-to-playlist">${!createNew&&targets.length?`<label>${t("Playlists")}<select name="playlist">${targets.map(playlist=>`<option value="${h(playlist.id)}">${h(playlist.name)}</option>`).join("")}</select></label>`:""}<label>${t(createNew?"Name":"Create playlist")}<input name="newName" placeholder="${h(t("Name"))}" ${createNew||!targets.length?"required":""}></label><p class="form-error" role="alert"></p><div class="actions"><button class="button primary" type="submit">${t("Save")}</button><button class="button" type="button" data-action="close-modal">${t("Cancel")}</button></div></form>`);
 const form=document.querySelector<HTMLFormElement>("#add-to-playlist")!;
 form.onsubmit=event=>{
  event.preventDefault();const data=new FormData(form),name=String(data.get("newName")||"").trim(),button=form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  if((createNew||!targets.length)&&!name){form.querySelector(".form-error")!.textContent=t("Name is required");return;}button.disabled=true;
  void(async()=>{try{
   let playlist=state.playlists.find(item=>item.id===data.get("playlist"));
   if(name){playlist=demo?{id:crypto.randomUUID(),name,songs:[]}:await Service.createPlaylist(name);state.playlists.push(playlist);}
   if(!playlist||playlist.smart)throw new Error(t("Name is required"));
   const seen=new Set(playlist.songs.map(song=>song.id)),updated={...playlist,songs:[...playlist.songs,...items.filter(song=>!seen.has(song.id))]};
   if(!demo)await Service.savePlaylist(updated);state.playlists=state.playlists.map(item=>item.id===updated.id?updated:item);selected.clear();closeModal();
   if(createNew)await navigate(`playlist:${updated.id}`);else render();toast(t("Save"));
  }catch(error){form.querySelector(".form-error")!.textContent=String(error);button.disabled=false;}})();
 };
}
/** 弹层打开时隐藏背景交互，关闭时恢复播放器当前模式的可访问状态。 */
function setModalBackground(blocked:boolean):void {
 for(const child of app.children){if(child.id!=="modal-root")(child as HTMLElement).inert=blocked||((rendered.expanded||miniMode)&&child.matches(".sidebar,.workspace"));}
 refreshToolbar();
}
/** 显示原生窗口中的可关闭表单弹层。 */
function modal(content: string): void { if(!document.querySelector(".modal-backdrop"))modalFocus=document.activeElement as HTMLElement;const root=document.querySelector("#modal-root")!;setModalBackground(true);root.innerHTML=`<div class="modal-backdrop"><section role="dialog" aria-modal="true" aria-labelledby="modal-heading" class="modal">${content}</section></div>`;const heading=root.querySelector("h2");if(heading)heading.id="modal-heading";createIcons({icons});root.querySelector<HTMLElement>("input,textarea,select,button")?.focus();root.querySelectorAll<HTMLElement>("[data-action]").forEach(node=>node.onclick=()=>void run(()=>action(node.dataset.action!)));bindRatingActions(root); }
/** 收起弹窗时完成退出动画，再释放表单和遮罩。 */
function closeModal(): void {
 setModalBackground(false);
 const backdrop=document.querySelector<HTMLElement>(".modal-backdrop");if(!backdrop)return;
 if(matchMedia("(prefers-reduced-motion: reduce)").matches){backdrop.remove();modalFocus?.focus();return;}
 backdrop.inert=true;
 backdrop.querySelector(".modal")?.animate([{opacity:1,transform:"scale(1)"},{opacity:0,transform:"translateY(8px) scale(.98)"}],{duration:160,fill:"forwards"});
 void backdrop.animate([{opacity:1},{opacity:0}],{duration:180,fill:"forwards"}).finished.finally(()=>{backdrop.remove();modalFocus?.focus();}).catch(()=>{});
}
function rememberDeviceOption(): string {
 return `<label class="checkbox-label"><input type="checkbox" name="rememberDevice">Remember this device for DSM sign-in</label>`;
}

function promptDSMCode(id: string): void {
 const profile=state.profiles.find(p=>p.id===id && p.providerType==="synologyAudioStation");
 if(!profile || document.querySelector(".modal-backdrop"))return;
 modal(`<h2>Synology Secure SignIn</h2>
  <form id="dsm-otp">
   <p>${h(profile.username)} @ ${h(profile.host)}</p>
   <label>Verification code (OTP)<input name="otp" type="password" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
   ${profile.scheme==="https"&&!profile.ignoreInvalidCertificate?rememberDeviceOption():""}
   <p class="form-error" role="alert"></p>
   <div class="actions"><button type="submit" class="button primary">${t("Connect")}</button><button type="button" class="button" data-action="close-modal">${t("Cancel")}</button></div>
  </form>`);
 const form=document.querySelector<HTMLFormElement>("#dsm-otp")!;
 const input=form.querySelector("input")!;
 const submit=form.querySelector<HTMLButtonElement>('[type="submit"]')!;
 form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  submit.disabled=true;
  const otp=input.value;
  input.value="";
  try{
   await Service.saveProfile(profile,"",otp,new FormData(form).has("rememberDevice"));
   if(form.isConnected)closeModal();
   if(source===id)await loadSource(id);
   else toast(t("Connected"));
  }catch(e){
   form.querySelector(".form-error")!.textContent=errorText(e);
   submit.disabled=false;
   input.focus();
  }
 };
}

function requiresDSMCode(id:string, error:unknown): boolean {
 if(!String(error).includes("Synology verification code required"))return false;
 promptDSMCode(id);
 return true;
}

/** 显示服务器配置表单，敏感凭证不预填或保存到网页。 */
function serverModal(profile?: Profile): void {
 const p=profile||{id:"",providerType:"synologyAudioStation",name:"",host:"",port:0,scheme:"https",username:"",ignoreInvalidCertificate:false,isQuickConnect:false};
 modal(`<h2>${t(p.id?"Edit server":"Add server")}</h2><form id="server-form"><label>${t("Music source")}<select name="providerType">${[["synologyAudioStation","Synology Audio Station"],["plex","Plex"],["jellyfin","Jellyfin"],["emby","Emby"],["webDAV","WebDAV"],["smb","SMB"]].map(([id,name])=>`<option value="${id}" ${p.providerType===id?"selected":""}>${name}</option>`).join("")}</select></label><div class="form-grid"><label>${t("Name")}<input name="name" value="${h(p.name)}" required></label><label>${t("Server address")}<input name="host" value="${h(profile&&p.providerType!=="smb"?`${p.scheme}://${p.host.includes(":")?`[${p.host}]`:p.host}${p.port?`:${p.port}`:""}${profile.basePath||""}`:p.host)}" placeholder="https://nas.example.com:5001" required></label><label>${t("Username")}<input name="username" value="${h(p.username)}" autocomplete="username"></label><label>${t("Password / token")}<input name="password" type="password" autocomplete="current-password"></label><label>QuickConnect ID<input name="quickConnectID" value="${h(p.quickConnectID||"")}"></label><label>OTP<input name="otp" type="password" autocomplete="one-time-code" inputmode="numeric"></label><label>${t("Library ID (optional)")}<input name="musicLibraryID" value="${h(p.musicLibraryID||"")}"></label><label>${t("Share / folder")}<input name="folder" value="${h(p.folder||"")}" placeholder="Music"></label></div><div id="dsm-remember">${rememberDeviceOption()}</div><label class="checkbox-label"><input name="trust" type="checkbox" ${p.ignoreInvalidCertificate?"checked":""}>${t("Trust self-signed certificate")}</label><p class="form-error" role="alert"></p><div class="actions"><button class="button primary" type="submit">${t("Connect")}</button><button class="button" type="button" data-action="close-modal">${t("Cancel")}</button></div></form>`);
 const provider=document.querySelector<HTMLSelectElement>('#server-form select[name="providerType"]')!;
 const remember=document.querySelector<HTMLElement>("#dsm-remember")!;
 const showRemember=()=>{remember.hidden=provider.value!=="synologyAudioStation";};
 provider.onchange=showRemember;
 showRemember();
 document.querySelector<HTMLFormElement>("#server-form")!.onsubmit=event=>{event.preventDefault();const form=event.currentTarget as HTMLFormElement;const data=new FormData(form);const button=form.querySelector<HTMLButtonElement>('[type="submit"]')!;button.disabled=true;button.textContent=t("Fetching your music…");void(async()=>{try{const qc=String(data.get("quickConnectID")||"").trim();const saved:Profile={...p,name:String(data.get("name")),host:String(data.get("host")),basePath:"",providerType:String(data.get("providerType")),username:String(data.get("username")),port:profile?.port||0,quickConnectID:qc,isQuickConnect:!!qc,musicLibraryID:String(data.get("musicLibraryID")||""),folder:String(data.get("folder")||""),ignoreInvalidCertificate:data.has("trust")};const result=demo?{...saved,id:saved.id||crypto.randomUUID()}:await Service.saveProfile(saved,String(data.get("password")||""),String(data.get("otp")||""),data.has("rememberDevice"));if(demo){state.signedOut=state.signedOut?.filter(id=>id!==result.id);state.profiles=state.profiles.filter(item=>item.id!==result.id);state.profiles.push(result);}else await refreshState();closeModal();view="library";await loadSource(result.id);}catch(e){form.querySelector(".form-error")!.textContent=errorText(e);button.disabled=false;button.textContent=t("Connect");}})();};
}
/** 按顺序执行下载任务，并显示每个任务完成或失败的结果。 */
async function processDownloads(): Promise<void> {
 if(downloading)return;downloading=true;
 try{while(downloadJobs.length){activeDownload=downloadJobs.shift()!;render();try{if(!demo)await Service.download(activeDownload);cachedSongs=demo?[...cachedSongs,...songs.filter(song=>song.id===activeDownload&&!cachedSongs.some(item=>item.id===song.id))]:await Service.downloads();toast(`${t("Downloaded")} · ${songs.find(song=>song.id===activeDownload)?.title||""}`);}catch(e){toast(String(e));}}}
 finally{activeDownload="";downloading=false;render();}
}
/** 建立 Web Audio 均衡器链，供用户实时调整播放音色。 */
function setupEQ(): void { applyEQ(); }
/** 将当前音频与预备通道的独立增益应用到音频图。 */
function applyEQ(): void { effects.update(state.settings,audio,otherAudio,queue[current],queue[current+1]); }
/** 同时更新当前和预备音频的速度，默认保持音高。 */
function applyPlaybackSpeed():void {
 const speed=Math.min(2,Math.max(.5,Number(state.settings.playbackSpeed)||1));
 for(const element of [audio,otherAudio]){element.playbackRate=speed;element.preservesPitch=state.settings.preservePitch!=="false";}
}
/** 累积实际播放经过的时间，跳转与恢复位置不增加有效播放次数。 */
function trackListening():void {
 const position=audio.currentTime,delta=position-lastListenPosition;lastListenPosition=position;
 if(audio.paused||!queue[current]||queue[current].profileID==="radio")return;
 if(delta>0&&delta<2)listenedSeconds+=delta/(audio.playbackRate||1);
 const threshold=Math.min(30,(Number.isFinite(audio.duration)?audio.duration:queue[current].duration)/2||30);
 if(playCountRecorded||listenedSeconds<threshold)return;
 playCountRecorded=true;const song=queue[current];
 if(demo){const stats=state.stats[song.id]||{rating:0,playCount:0,lastPlayed:0};state.stats[song.id]={...stats,playCount:stats.playCount+1,lastPlayed:Date.now()};return;}
 void Service.recordCompletedPlay(song.id).then(stats=>{state.stats[song.id]=stationActive()&&importedRatings.has(song.id)?{...stats,rating:songRating(song.id),ratingOrigin:"station"}:stats;}).catch(error=>{playCountRecorded=false;toast(String(error));});
}
/** 只在播放页可见、音乐播放中且允许动态效果时绘制真实频谱。 */
function startSpectrum():void {
 cancelAnimationFrame(spectrumFrame);
 const canvas=document.querySelector<HTMLCanvasElement>(".audio-spectrum");
 if(!canvas)return;canvas.hidden=state.settings.visualizer!=="true";
 if(canvas.hidden||audio.paused||document.hidden||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
 const context=canvas.getContext("2d");if(!context)return;
 const color=getComputedStyle(canvas).color;
 /** 频谱只读取当前音频图，停止播放后立即释放帧循环。 */
 const draw=():void=>{
  if(!canvas.isConnected||audio.paused||document.hidden)return;
  const data=effects.frequencies();if(!data)return;
  context.clearRect(0,0,canvas.width,canvas.height);context.fillStyle=color;
  for(let index=0;index<40;index++){const height=data[Math.floor(index*data.length/40)]/255*(canvas.height-4);context.globalAlpha=.3+height/canvas.height*.6;context.fillRect(index*16,canvas.height-height,9,height);}
  spectrumFrame=requestAnimationFrame(draw);
 };
 draw();
}
/** 集中编辑十段均衡器、ReplayGain、声道平衡、速度和真实频谱。 */
function audioSettings():void {
 const settings=state.settings,bands=equalizerBands(settings);
 modal(`<h2>${t("Audio settings")}</h2><form id="audio-settings"><label>${t("Equalizer")}<select name="equalizer">${["Flat","Bass","Acoustic","Vocal","Electronic","Custom"].map(name=>`<option value="${name}" ${(settings.equalizer||"Flat")===name?"selected":""}>${t(name)}</option>`).join("")}</select></label><div class="equalizer-bands">${eqFrequencies.map((frequency,index)=>`<label class="eq-band"><span aria-hidden="true">${bands[index]>0?"+":""}${bands[index]}</span><input name="band${index}" type="range" min="-12" max="12" step="1" value="${bands[index]}" aria-label="${frequency} Hz"><span>${frequency>=1000?`${frequency/1000}k`:frequency}</span></label>`).join("")}</div><div class="form-grid"><label>${t("Preamp")}<input name="preamp" type="number" min="-12" max="12" step="1" value="${Number(settings.preamp)||0}"></label><label>ReplayGain<select name="replayGain">${[["off","Off"],["track","Track gain"],["album","Album gain"]].map(([value,label])=>`<option value="${value}" ${(settings.replayGain||"off")===value?"selected":""}>${t(label)}</option>`).join("")}</select></label><label>${t("Balance")}<input name="balance" type="range" min="-1" max="1" step="0.05" value="${Number(settings.balance)||0}"></label><label>${t("Playback speed")}<select name="playbackSpeed">${[.5,.75,1,1.25,1.5,1.75,2].map(value=>`<option value="${value}" ${Number(settings.playbackSpeed||1)===value?"selected":""}>${value}×</option>`).join("")}</select></label></div><label class="checkbox-label"><input name="preservePitch" type="checkbox" ${settings.preservePitch!=="false"?"checked":""}>${t("Preserve pitch")}</label><label class="checkbox-label"><input name="preventClipping" type="checkbox" ${settings.preventClipping!=="false"?"checked":""}>${t("Prevent clipping")}</label><label class="checkbox-label"><input name="visualizer" type="checkbox" ${settings.visualizer==="true"?"checked":""}>${t("Audio visualizer")}</label><p class="muted audio-note">${t("ReplayGain uses existing tags; tracks without tags keep their original level.")}</p><div class="actions"><button class="button primary" type="button" data-action="finish-audio-settings">${t("Close")}</button><button class="button" type="button" data-action="reset-audio">${t("Reset audio")}</button></div></form>`);
 const form=document.querySelector<HTMLFormElement>("#audio-settings")!;
 form.oninput=event=>{
  const target=event.target as HTMLInputElement|HTMLSelectElement,data=new FormData(form);
  if(target.name.startsWith("band"))form.querySelector<HTMLSelectElement>('[name="equalizer"]')!.value="Custom";
  if(target.name==="equalizer"){const preset=equalizerBands({...settings,equalizer:String(data.get("equalizer"))});form.querySelectorAll<HTMLInputElement>('.eq-band input').forEach((input,index)=>input.value=String(preset[index]));}
  for(const key of ["equalizer","preamp","balance","replayGain","playbackSpeed"])settings[key]=String(new FormData(form).get(key));
  for(const key of ["preservePitch","preventClipping","visualizer"])settings[key]=String(new FormData(form).has(key));
  settings.equalizerBands=JSON.stringify([...form.querySelectorAll<HTMLInputElement>('.eq-band input')].map(input=>{input.previousElementSibling!.textContent=`${Number(input.value)>0?"+":""}${input.value}`;return Number(input.value);}));
  applyEQ();applyPlaybackSpeed();startSpectrum();void effects.resume().catch(error=>toast(String(error)));
 };
 form.onchange=()=>{syncNowPlaying();if(!demo)void Service.saveSettings(settings).catch(error=>toast(String(error)));};
}
/** 自定义窗口内快捷键，拒绝重复键和已有的导航、输入快捷键。 */
function shortcutsModal():void {
 const saved=shortcuts(state.settings),labels:Record<string,string>={toggle:"Play / pause",next:"Next track",previous:"Previous track",mute:"Mute","volume-up":"Volume up","volume-down":"Volume down","seek-forward":"Seek forward","seek-backward":"Seek backward","mini-player":"Mini player","now-playing":"Now playing",queue:"Queue",lyrics:"Lyrics"};
 modal(`<h2>${t("Keyboard shortcuts")}</h2><form id="shortcuts-form"><p class="audio-note muted">${t("Click a field and press a key combination. Shortcuts work in the active app window.")}</p><div class="shortcut-list">${Object.keys(defaultShortcuts).map(action=>`<label><span>${t(labels[action])}</span><input readonly data-shortcut="${action}" data-chord="${h(saved[action])}" value="${h(shortcutLabel(saved[action],platform))}" aria-label="${h(t(labels[action]))}"></label>`).join("")}</div><p class="form-error" role="alert"></p><div class="actions"><button class="button primary" type="submit">${t("Save")}</button><button class="button" type="button" id="reset-shortcuts">${t("Restore defaults")}</button><button class="button" type="button" data-action="close-modal">${t("Cancel")}</button></div></form>`);
 const form=document.querySelector<HTMLFormElement>("#shortcuts-form")!;
 form.querySelectorAll<HTMLInputElement>("[data-shortcut]").forEach(input=>input.onkeydown=event=>{
  if(["Tab","Escape"].includes(event.key))return;
  event.preventDefault();event.stopPropagation();const chord=shortcutChord(event);if(!chord)return;
  const reserved=["Primary+KeyK","Primary+KeyA","Primary+KeyC","Primary+KeyV","Primary+KeyX","Primary+KeyZ","Primary+KeyQ","Primary+Shift+KeyQ","Primary+KeyW","Primary+KeyO","Primary+Shift+KeyO","Primary+KeyN","Alt+ArrowLeft","Alt+ArrowRight"];
  if(reserved.includes(chord)||[...form.querySelectorAll<HTMLInputElement>("[data-shortcut]")].some(other=>other!==input&&other.dataset.chord===chord)){form.querySelector(".form-error")!.textContent=t("This shortcut is already in use.");return;}
  if(!/[+]/.test(chord)&&!chord.startsWith("Arrow")&&!/^F\d+$/.test(chord)&&chord!=="Space"){form.querySelector(".form-error")!.textContent=t("Include Command, Control or Option for letter shortcuts.");return;}
  input.dataset.chord=chord;input.value=shortcutLabel(chord,platform);form.querySelector(".form-error")!.textContent="";
 });
 form.querySelector<HTMLButtonElement>("#reset-shortcuts")!.onclick=()=>{form.querySelectorAll<HTMLInputElement>("[data-shortcut]").forEach(input=>{input.dataset.chord=defaultShortcuts[input.dataset.shortcut!];input.value=shortcutLabel(input.dataset.chord,platform);});};
 form.onsubmit=event=>{event.preventDefault();void run(async()=>{state.settings.shortcuts=JSON.stringify(Object.fromEntries([...form.querySelectorAll<HTMLInputElement>("[data-shortcut]")].map(input=>[input.dataset.shortcut,input.dataset.chord])));if(!demo)await Service.saveSettings(state.settings);closeModal();});};
}
/** 执行工具栏、菜单和快捷键共享的动作。 */
function radioModal(){
 modal(`<h2>${t("Add station")}</h2><form id="new-station">
  <label>${t("Name")}<input name="name" required></label>
  <label>URL<input name="address" type="url" required pattern="https?://.+" placeholder="https://"></label>
  <div class="actions"><button type="submit" class="button primary">${t("Save")}</button><button type="button" class="button" data-action="close-modal">${t("Cancel")}</button></div></form>`);
 const form=document.querySelector<HTMLFormElement>("#new-station")!;
 form.onsubmit=e=>{
  e.preventDefault();
  const data=new FormData(form),address=String(data.get("address")),name=String(data.get("name")).trim();
  void run(async()=>{
   const song=demo?{id:crypto.randomUUID(),title:name,path:address,profileID:"radio",album:"Radio",artist:"",artwork:"",genre:"",codec:"",duration:0,trackNumber:0}:await Service.saveRadioStation(name,address);
   (state.radioStations??=[]).push(song);
   closeModal();await navigate("user-radio");
  });
 };
}
async function action(name:string):Promise<void>{
 if(stationActive()){
  if(name==="manage-servers"){await navigate("settings");document.getElementById("server-profiles")?.scrollIntoView();return;}
  if(name==="add-station")return radioModal();
  if(name==="remove-station"&&view==="user-radio"){
   const song=actionTracks()[0];
   if(!song||!confirm(t("Remove")+" · "+song.title+"?"))return;
   if(!demo)await Service.removeRadioStation(song.id);
   state.radioStations=state.radioStations?.filter(item=>item.id!==song.id);
   selected.clear();render();return;
  }
  if(name==="favorite-station"){
   const id=actionTracks()[0]?.id;
   if(id)app.querySelector<HTMLButtonElement>(`[data-favorite="${CSS.escape(id)}"]`)?.click();
   return;
  }
  if(name==="pin-selection"){
   const next=selectedPins().filter(pin=>!pins().some(p=>p.target===pin.target));
   if(next.length){savePins([...pins(),...next]);toast(t("My Pins")+" · "+next.length);}
   return;
  }
  if(name==="download-queue")return downloadTracks(queue);
  if(name.startsWith("selection-"))return selectionAction(name);
  if(name==="clear-ratings"){ratings.clear();selected.clear();restoreScroll(0);render();return;}
  if(name==="clear-scope"){searchScope="library";restoreScroll(0);render();document.querySelector<HTMLInputElement>("#search")?.focus();return;}
  if(name==="help"){
   const link="https://github.com/ZanwingMak/SynoMusic#music-sources-and-library";
   if(demo)window.open(link,"_blank","noopener,noreferrer");
   else await Service.openLink(link);
   return;
  }
  if(name==="sign-out"){await signOut();return;}
  if(name==="download-selected")return downloadTracks(shownSongs.filter(song=>selected.has(song.id)));
  if(name==="stop"){stopPlayback();return;}
  if(name==="close-output"||name==="airplay"||name==="audio-settings"){
   document.querySelector(".station-output")?.removeAttribute("open");
   if(name==="close-output")return;
  }
  if(name==="mute"){
   const station=!miniMode;
   const muted=!audio.muted&&(audio.volume>0||!station);
   audio.muted=otherAudio.muted=muted;
   if(station&&!muted&&audio.volume===0){
    audio.volume=0.5;state.settings.volume=String(audio.volume);
    if(!demo)await Service.saveSettings(state.settings);
   }
   render();return;
  }
  if(name==="back"||name==="forward"){const from=name==="back"?backStack:forwardStack;const to=name==="back"?forwardStack:backStack;const target=from.pop();if(target){to.push({view,search,scope:searchScope,scroll:contentScroll()});await navigate(target.view,false);search=target.search;searchScope=target.scope;render();restoreScroll(target.scroll);}return;}
  if(name==="sort-direction"){state.settings[libraryPreference("sortDescending")]=String(state.settings[libraryPreference("sortDescending")]!=="true");if(!demo)await Service.saveSettings(state.settings);render();return;}
  if(name==="queue"||name==="lyrics"){queueSelection=-1;nowPlaying=false;panel=panel===name?"":name;if(panel==="lyrics")requestLyrics();render();return;}if(name==="close-panel"){panel="";render();return;}
  if(name==="refresh"&&familyRoute(view)){
   const name=familyRoute(view)!.name;
   genreMembers.delete(name);
   if(serverGenres)await navigate(view,false);else await loadSource(source);
   return;
  }
  if(name==="refresh"){if((isFolder(view)&&source!=="local")||["radio","podcasts","downloads","server-playlists","shared"].includes(view)||view.startsWith("server-playlist:")||view.startsWith("mix:"))await navigate(view,false);else await loadSource(source);return;}
 }else{
   if(name==="download-selected"){for(const song of shownSongs.filter(song=>selected.has(song.id)&&!["local","radio"].includes(song.profileID))){if(song.id!==activeDownload&&!downloadJobs.includes(song.id)&&!cachedSongs.some(item=>item.id===song.id))downloadJobs.push(song.id);}void processDownloads();return;}
   if(name==="mute"){const muted=!audio.muted;audio.muted=muted;otherAudio.muted=muted;render();return;}
   if(name==="back"||name==="forward"){const from=name==="back"?backStack:forwardStack;const to=name==="back"?forwardStack:backStack;const target=from.pop();if(target){to.push({view,search,scope:searchScope,scroll:0});await navigate(target.view,false);search=target.search;render();}return;}
   if(name==="sort-direction"){state.settings[libraryPreference("sortDescending")]=String(state.settings[libraryPreference("sortDescending")]!=="true");page=0;if(!demo)await Service.saveSettings(state.settings);render();return;}
   if(name==="queue"||name==="lyrics"){nowPlaying=false;panel=panel===name?"":name;if(panel==="lyrics")requestLyrics();render();return;}if(name==="close-panel"){panel="";render();return;}
   if(name==="refresh"){if(["radio","podcasts","downloads","server-playlists"].includes(view)||view.startsWith("server-playlist:")||view.startsWith("mix:"))await navigate(view,false);else await loadSource(source);return;}
 }
 if(name==="show-main"||name==="show-queue"||name==="show-settings"){
  if(miniMode)await action("mini-player");
  if(name==="show-queue"){nowPlaying=false;panel="queue";render();}
  if(name==="show-settings")await navigate("settings");
  return;
 }
 if(name==="skins"){await navigate("settings");document.querySelector('.skin-card input:checked')?.scrollIntoView({block:"nearest"});document.querySelector<HTMLInputElement>('.skin-card input:checked')?.focus({preventScroll:true});return;}
 if(name==="lyric-settings"){lyricSettings();return;}
 if(name==="retry-lyrics"){requestLyrics(true);return;}
 if(name==="follow-lyrics"){state.settings.lyricAutoScroll=String(state.settings.lyricAutoScroll==="false"||lyricScrollPausedUntil>performance.now());lyricScrollPausedUntil=0;if(!demo)await Service.saveSettings(state.settings);render();return;}
 if(name==="volume-up"||name==="volume-down"){audio.volume=Math.min(1,Math.max(0,audio.volume+(name==="volume-up"?.05:-.05)));state.settings.volume=String(audio.volume);if(!demo)await Service.saveSettings(state.settings);render();return;}
 if(name==="seek-forward"||name==="seek-backward"){seekPosition(Math.max(0,(audio.src?audio.currentTime:resumePosition)+(name==="seek-forward"?10:-10)));return;}
 if(name==="import-lyrics"){if(!demo){const text=await Service.importLyrics();if(text)document.querySelector<HTMLTextAreaElement>('[name="lyrics"]')!.value=text;}return;}
 if(name==="export-lyrics"){if(!demo)await Service.exportLyrics(document.querySelector<HTMLTextAreaElement>('[name="lyrics"]')?.value||lyrics);return;}
 if(name==="shortcuts"){shortcutsModal();return;}
 if(name==="new-smart-playlist"){smartPlaylistModal();return;}
 if(name==="edit-smart-playlist"){smartPlaylistModal(state.playlists.find(item=>item.id===view.slice(9)));return;}
 if(name==="import-playlist"){if(demo){toast(t("Available in the desktop app"));return;}const result=await Service.importPlaylist();if(result.playlist?.id){state.playlists.push(result.playlist);await navigate(`playlist:${result.playlist.id}`);if(result.missing)toast(`${result.missing} ${t("Unmatched tracks")}`);}return;}
 if(name==="export-playlist"){const playlist=state.playlists.find(item=>item.id===view.slice(9));if(playlist&&!demo)await Service.exportPlaylist({...playlist,songs:[...shownSongs]});return;}
 if(name==="clear-history"){if(!confirm(t("Clear history")+"?"))return;if(!demo)await Service.clearListeningHistory();state.history=[];state.queueHistory=[];render();return;}
 if(name==="finish-audio-settings"){closeModal();render();return;}
 if(name==="reset-audio"){for(const key of ["equalizer","equalizerBands","preamp","balance","replayGain","playbackSpeed","preservePitch","preventClipping","visualizer"])delete state.settings[key];applyEQ();applyPlaybackSpeed();if(!demo)await Service.saveSettings(state.settings);audioSettings();return;}
 if(name==="mini-player"){miniMode=!miniMode;nowPlaying=false;if(!demo){await Service.setMiniPlayer(miniMode);if(miniMode)await Service.setPlayerOnTop(miniPinned);}render();return;}
 if(name==="pin-mini"){miniPinned=!miniPinned;if(!demo)await Service.setPlayerOnTop(miniPinned);render();return;}
 if(name==="ab-loop"){const position=audio.src?audio.currentTime:resumePosition;if(abStart===null){abStart=position;}else if(abEnd===null&&position>abStart+.5){abEnd=position;}else{abStart=null;abEnd=null;}render();return;}
 if(name==="audio-settings"){audioSettings();return;}
 if(name==="now-playing"){if(miniMode){await action("mini-player");return;}if(!queue[current])return;nowPlaying=!nowPlaying;if(nowPlaying)panel="";if(nowPlaying)requestLyrics();render();return;}
 if(name==="queue-selected"){enqueue(shownSongs.filter(song=>selected.has(song.id)));return;}
 if(name==="select-all"||name==="clear-selection"){
  if(name==="select-all")shownSongs.forEach(song=>selected.add(song.id));else selected.clear();
  if(stationActive())syncStationSelection();else render();
  return;
 }
 if(name==="queue-next-all"||name==="queue-last-all"){enqueue(shownSongs,name==="queue-next-all");return;}
 if(name==="rename-playlist"){renamePlaylist();return;}
 if(name==="save-queue"){playlistModal(queue,true);return;}
 if(name==="clear-queue"){await archiveQueue();lyricRequest++;lyricsLoading=false;lyricsSong="";cancelTransition();audio.pause();audio.removeAttribute("src");audio.load();queue=[];queueSelection=-1;current=-1;resumePosition=0;lyrics="";abStart=null;abEnd=null;syncNowPlaying();render();return;}
 if(name==="sync-cloud"){if(!demo){toast(t("Syncing…"));await Service.syncCloud();await refreshState();}render();toast(t("Sync now"));return;}
 if(name==="server"){serverModal();return;}if(name==="close-modal"){closeModal();return;}
 if(name==="play"){if(audio.paused)await toggle();return;}if(name==="pause"){pausePlayback();return;}
 if(name==="toggle"){await toggle();return;}if(name==="next"){await next();return;}if(name==="previous"){await previousTrack();return;}
 if(name==="shuffle"){shuffle=!shuffle;resetShuffle();savePlayback();render();return;}if(name==="repeat"){repeat=repeat==="off"?"all":repeat==="all"?"one":"off";savePlayback();render();return;}
 if(name==="play-all"||name==="shuffle-all"){await playList(shownSongs,name==="shuffle-all");return;}
 if(name==="import"||name==="import-files"){if(!demo){if(name==="import-files")await Service.importMusicFiles();else await Service.importMusic();await refreshState();}view="local";await loadSource("local");return;}
 if(name==="export"){if(!demo)await Service.exportProfiles();return;}if(name==="import-profiles"){if(!demo){await Service.importProfiles();await refreshState();}render();return;}
 if(name==="support"){if(!demo)await Service.openLink("https://apps.apple.com/app/id6784094020");return;}
 if(name==="airplay"){const player=audio as HTMLAudioElement&{webkitShowPlaybackTargetPicker?:()=>void};if(player.webkitShowPlaybackTargetPicker)player.webkitShowPlaybackTargetPicker();return;}
 if(name==="new-playlist"){playlistModal([],true);return;}if(name==="add-selected"){playlistModal(shownSongs.filter(s=>selected.has(s.id)));return;}
 if(name==="delete-playlist"){const id=view.slice(9);if(!confirm(t("Remove")+"?"))return;if(!demo)await Service.deletePlaylist(id);state.playlists=state.playlists.filter(p=>p.id!==id);view="playlists";render();return;}
 if(name==="edit-lyrics"){if(!queue[current]){toast(t("Choose a song to see lyrics"));return;}const editedSong=queue[current].id;modal(`<h2>${t("Edit lyrics")}</h2><form id="lyric-form"><textarea name="lyrics" rows="14">${h(lyrics)}</textarea><div class="actions"><button type="button" class="button" data-action="import-lyrics">${t("Import lyrics")}</button><button type="button" class="button" data-action="export-lyrics">${t("Export lyrics")}</button></div><div class="actions"><button class="button primary">${t("Save")}</button><button type="button" class="button" data-action="close-modal">${t("Cancel")}</button></div></form>`);document.querySelector<HTMLFormElement>("#lyric-form")!.onsubmit=e=>{e.preventDefault();void run(async()=>{const text=String(new FormData(e.currentTarget as HTMLFormElement).get("lyrics")||"");if(!demo)await Service.saveLyrics(editedSong,text);state.lyrics[editedSong]=text;if(queue[current]?.id===editedSong){lyrics=text;lyricRequest++;lyricsLoading=false;lyricsError="";}closeModal();render();});};return;}
}

/** 为曲目信息弹层绑定评分按钮，更新后立即显示新的评分。 */
function bindRatingActions(root:ParentNode=document):void {
 if(!stationActive()){
  root.querySelectorAll<HTMLElement>("[data-rate-song]").forEach(node=>node.onclick=()=>void run(async()=>{const id=node.dataset.rateSong!,rating=Number(node.dataset.rating);const stats=state.stats[id]||{rating:0,playCount:0,lastPlayed:0};state.stats[id]=demo?{...stats,rating}:await Service.rateSong(id,rating);const song=[...shownSongs,...queue].find(item=>item.id===id);if(song){trackInfo(song);document.querySelector<HTMLElement>(`[data-rate-song="${CSS.escape(id)}"][data-rating="${rating}"]`)?.focus();}}));
  return;
 }
 root.querySelectorAll<HTMLElement>("[data-rate-song]").forEach(node=>node.onclick=()=>void run(async()=>{const id=node.dataset.rateSong!,rating=Number(node.dataset.rating);const song=[...shownSongs,...queue].find(item=>item.id===id);if(song){await applyRating([song],rating);trackInfo(song);document.querySelector<HTMLElement>(`[data-rate-song="${CSS.escape(id)}"][data-rating="${rating}"]`)?.focus();}}));
}
/** 为当前 DOM 绑定用户操作，所有异步失败都有可见反馈。 */
function bindRowControls(root:ParentNode){
 bindRatingActions(root);
 root.querySelectorAll<HTMLElement>("[data-reveal]").forEach(node=>node.onclick=()=>void run(async()=>{if(!demo)await Service.revealLocalSong(node.dataset.reveal!);}));
 root.querySelectorAll<HTMLElement>("[data-remove-local]").forEach(node=>node.onclick=()=>void run(async()=>{if(!confirm(t("Remove from library without deleting the original file?") ))return;const id=node.dataset.removeLocal!;if(!demo)await Service.removeLocalSong(id);state.imports=state.imports.filter(song=>song.id!==id);state.playlists=state.playlists.map(playlist=>({...playlist,songs:playlist.songs.filter(song=>song.id!==id)}));if(source==="local")songs=state.imports;render();}));
 root.querySelectorAll<HTMLElement>("[data-info]").forEach(node=>node.onclick=()=>{const song=[...shownSongs,...favoriteSongs()].find(item=>item.id===node.dataset.info);if(song)trackInfo(song);});
 root.querySelectorAll<HTMLElement>("[data-queue-edit]").forEach(node=>node.onclick=()=>void run(()=>editQueue(Number(node.dataset.index),node.dataset.queueEdit!)));
 bindReorderRows(root,".queue-row",(from,to)=>editQueue(Number(from.dataset.queueRow),"move",Number(to.dataset.queueRow)));
 root.querySelectorAll<HTMLElement>("[data-playlist-remove]").forEach(node=>node.onclick=()=>void run(async()=>{const playlist=state.playlists.find(item=>item.id===view.slice(9));if(playlist)await updatePlaylist({...playlist,songs:playlist.songs.filter(song=>song.id!==node.dataset.playlistRemove)});}));
 root.querySelectorAll<HTMLElement>(".song-row[data-song-id]").forEach(node=>{node.oncontextmenu=event=>{event.preventDefault();document.querySelectorAll<HTMLDetailsElement>(".track-menu[open]").forEach(menu=>menu.open=false);const menu=node.querySelector<HTMLDetailsElement>(".track-menu");if(menu)menu.open=true;};});
 if(stationActive())bindStationRows(root);
 bindReorderRows(root,'.song-row[data-reorderable="true"]',async(from,to)=>{const playlist=state.playlists.find(item=>item.id===view.slice(9));if(!playlist)return;if((state.settings[libraryPreference("librarySort")]||"default")!=="default"){toast(t("Use default order to rearrange"));return;}const list=[...playlist.songs],start=list.findIndex(song=>song.id===from.dataset.songId),end=list.findIndex(song=>song.id===to.dataset.songId);if(start<0||end<0)return;const [song]=list.splice(start,1);list.splice(end,0,song);await updatePlaylist({...playlist,songs:list});});
 root.querySelectorAll<HTMLElement>("[data-view]").forEach(node=>node.onclick=()=>void run(async()=>{const target=node.dataset.songSource;if(target&&target!==source){if(target!=="local"&&!state.profiles.some(profile=>profile.id===target)){toast(t("Music source is unavailable. Reconnect it in Settings."));return;}if(reconnectIfNeeded(target))return;await loadSource(target);}await navigate(node.dataset.view!);}));
 bindActions(root);
 root.querySelectorAll<HTMLElement>("[data-listen]").forEach(node=>node.onclick=()=>void run(()=>listenToSong(node.dataset.listen!)));
 root.querySelectorAll<HTMLElement>("[data-play]").forEach(node=>node.onclick=()=>void run(async()=>{const list=libraryDashboard()?favoriteSongs():shownSongs;await playList(list,false,list.findIndex(s=>s.id===node.dataset.play));}));
 root.querySelectorAll<HTMLElement>("[data-favorite]").forEach(node=>node.onclick=()=>void run(async()=>{const id=node.dataset.favorite!,song=[...shownSongs,...queue,...favoriteSongs()].find(song=>song.id===id),enabled=demo?!state.favorites.includes(id):await Service.toggleFavorite(id);state.favorites=state.favorites.filter(value=>value!==id);if(enabled)state.favorites.push(id);state.favoriteSongs=state.favoriteSongs.filter(song=>song.id!==id);if(enabled&&song)state.favoriteSongs.push(song);render();}));
 root.querySelectorAll<HTMLInputElement>("[data-select]").forEach(node=>node.onchange=()=>{
  const id=node.dataset.select!;
  if(node.checked)selected.add(id);else selected.delete(id);
  if(stationActive()){syncStationSelection();return;}
  render();
  document.querySelector<HTMLInputElement>(`[data-select="${CSS.escape(id)}"]`)?.focus();
 });
 root.querySelectorAll<HTMLElement>("[data-add]").forEach(node=>node.onclick=()=>playlistModal([...shownSongs,...favoriteSongs()].filter((song,index,list)=>song.id===node.dataset.add&&list.findIndex(item=>item.id===song.id)===index)));
 root.querySelectorAll<HTMLElement>("[data-queue],[data-queue-last]").forEach(node=>node.onclick=()=>{const id=node.dataset.queue||node.dataset.queueLast;enqueue([...shownSongs,...favoriteSongs()].filter((song,index,list)=>song.id===id&&list.findIndex(item=>item.id===id)===index),!!node.dataset.queue);});
 root.querySelectorAll<HTMLElement>("[data-download]").forEach(node=>node.onclick=()=>{const id=node.dataset.download!;if(id===activeDownload||downloadJobs.includes(id))return;downloadJobs.push(id);void processDownloads();});
 root.querySelectorAll<HTMLElement>("[data-remove-download]").forEach(node=>node.onclick=()=>void run(async()=>{const id=node.dataset.removeDownload!;if(!demo)await Service.removeDownload(id);cachedSongs=cachedSongs.filter(song=>song.id!==id);render();toast(t("Download removed"));}));
 root.querySelectorAll<HTMLElement>("[data-queue-index]").forEach(node=>{
  const i=Number(node.dataset.queueIndex);
  const start=()=>void run(()=>play(i));
  if(!stationQueue()){node.onclick=start;return;}
  node.classList.toggle("queue-selected",i===queueSelection);
  node.oncontextmenu=e=>{e.preventDefault();queueSelection=i;syncStationSelection();openRowMenu(e);};
  node.onclick=e=>{
   if(e.detail===0||secondClick(e,'queue:'+i)){start();return;}
   queueSelection=i;
   syncStationSelection();
  };
 });
}
function bindUpstreamControls(){
 document.querySelectorAll<HTMLElement>("[data-queue-page]").forEach(node=>node.onclick=()=>{queuePage=Number(node.dataset.queuePage);render();});
 document.querySelectorAll<HTMLButtonElement>("[data-page]").forEach(node=>node.onclick=()=>{page=Number(node.dataset.page);render();document.querySelector(".content")?.scrollTo(0,0);});
 const sorting=document.querySelector<HTMLSelectElement>("#sort-library");if(sorting)sorting.onchange=()=>void run(async()=>{state.settings[libraryPreference("librarySort")]=sorting.value;page=0;if(!demo)await Service.saveSettings(state.settings);render();});
 const favoritesScope=document.querySelector<HTMLSelectElement>("#favorites-scope");if(favoritesScope)favoritesScope.onchange=()=>void run(async()=>{state.settings[libraryPreference("favoritesScope")]=favoritesScope.value;page=0;selected.clear();if(!demo)await Service.saveSettings(state.settings);render();});
 const scope=document.querySelector<HTMLSelectElement>("#search-scope");if(scope)scope.onchange=()=>{selected.clear();searchScope=scope.value==="page"?"page":"library";page=0;render();};
 bindTrackMenus();
 const searchInput=document.querySelector<HTMLInputElement>("#search")!;
 /** 搜索刷新后恢复光标，中文输入法组词期间保留原输入框。 */
 const updateSearch=(event:Event):void=>{if(event instanceof InputEvent&&event.isComposing)return;const start=searchInput.selectionStart,end=searchInput.selectionEnd;search=searchInput.value;page=0;selected.clear();render();const next=document.querySelector<HTMLInputElement>("#search")!;next.focus();next.setSelectionRange(start,end);};
 searchInput.oninput=updateSearch;searchInput.addEventListener("compositionend",updateSearch);
 document.querySelector<HTMLSelectElement>("#source")!.onchange=e=>{const input=e.target as HTMLSelectElement;if(reconnectIfNeeded(input.value)){input.value=source;return;}view="library";void run(()=>loadSource(input.value));};
}

function bindActions(root:ParentNode){
 root.querySelectorAll<HTMLElement>("[data-action]").forEach(node=>node.onclick=()=>void run(()=>action(node.dataset.action!)));
}
function bindPlaylistTargets(root:ParentNode){
 root.querySelectorAll<HTMLButtonElement>("[data-playlist-target]").forEach(button=>button.onclick=()=>void run(async()=>{
  const playlist=state.playlists.find(p=>p.id===button.dataset.playlistTarget&&!p.smart);
  if(!playlist)return;
  const items=actionTracks();
  const added=items.length?items:stationQueue()?queue:[];
  const seen=new Set(playlist.songs.map(s=>s.id));
  const songs=[...playlist.songs,...added.filter(s=>!seen.has(s.id)&&seen.add(s.id))];
  await updatePlaylist({...playlist,songs});toast(playlist.name);
 }));
}

function bindStationControls(){
 bindGenreArt();
 bindAccountMenu(app);
 bindStationSidebar(app,stationQueue(),()=>void action("queue"),refreshToolbar);
 app.querySelectorAll<HTMLButtonElement>("[data-unpin]").forEach(b=>b.onclick=()=>savePins(pins().filter((_,i)=>i!==Number(b.dataset.unpin))));
 bindPlaylistTargets(app);
 bindCollectionSelection();
 bindRatingFilter(app,()=>{selected.clear();render();app.querySelector(".content")?.scrollTo(0,0);});
 document.querySelectorAll<HTMLButtonElement>("button[data-layout]").forEach(button=>button.onclick=()=>void run(async()=>{
  state.settings["layout."+layoutKey()]=button.dataset.layout!;
  render();
  document.querySelector(".content")?.scrollTo(0,0);
  if(!demo)await Service.saveSettings(state.settings);
 }));
 bindCatalog(render,()=>restoreScroll(0));
 trackColumns.bind(render,key=>void run(async()=>{
  if(customTrackOrder()){
   const same=customSort.key===key;
   customSort.key=same&&customSort.descending?"default":key;
   customSort.descending=same&&!customSort.descending;
   restoreScroll(0);render();return;
  }
  const same=state.settings[libraryPreference("librarySort")]===key;
  const reset=same&&state.settings[libraryPreference("sortDescending")]==="true";
  state.settings[libraryPreference("sortDescending")]=String(same&&!reset);
  state.settings[libraryPreference("librarySort")]=reset?"default":key;restoreScroll(0);render();
  if(!demo)await Service.saveSettings(state.settings);
 }));
 const sorting=document.querySelector<HTMLSelectElement>("#sort-library");if(sorting)sorting.onchange=()=>void run(async()=>{state.settings[libraryPreference("librarySort")]=sorting.value;if(!demo)await Service.saveSettings(state.settings);render();});
 const favoritesScope=document.querySelector<HTMLSelectElement>("#favorites-scope");if(favoritesScope)favoritesScope.onchange=()=>void run(async()=>{state.settings[libraryPreference("favoritesScope")]=favoritesScope.value;selected.clear();if(!demo)await Service.saveSettings(state.settings);render();});
 function changeScope(value:string){
  ratings.clear();selected.clear();searchScope=value as keyof typeof searchFields;
  restoreScroll(0);render();document.querySelector<HTMLInputElement>("#search")?.focus();
 }
 const scope=document.querySelector<HTMLSelectElement>("#search-scope");
 if(scope)scope.onchange=()=>changeScope(scope.value);
 app.querySelectorAll<HTMLButtonElement>("[data-scope]").forEach(b=>b.onclick=()=>changeScope(b.dataset.scope!));
 const searchInput=document.querySelector<HTMLInputElement>("#search")!;
 /** 搜索刷新后恢复光标，中文输入法组词期间保留原输入框。 */
 const updateSearch=(event:Event):void=>{if(event instanceof InputEvent&&event.isComposing)return;const start=searchInput.selectionStart,end=searchInput.selectionEnd;ratings.clear();search=searchInput.value;selected.clear();render();const next=document.querySelector<HTMLInputElement>("#search")!;next.focus();next.setSelectionRange(start,end);};
 searchInput.oninput=updateSearch;searchInput.addEventListener("compositionend",updateSearch);
 const sourceSelect=document.querySelector<HTMLSelectElement>("#source");
 function switchSource(id:string){
  if(reconnectIfNeeded(id)){if(sourceSelect)sourceSelect.value=source;return;}
  if(id===source)return;
  view="library";search="";void run(()=>loadSource(id));
 }
 if(sourceSelect)sourceSelect.onchange=()=>switchSource(sourceSelect.value);
 document.querySelectorAll<HTMLElement>("[data-switch-source]").forEach(node=>node.onclick=()=>switchSource(node.dataset.switchSource!));
}

function bind():void {
 bindRowControls(document);
 if(stationActive())bindStationControls();
 else bindUpstreamControls();
 document.querySelectorAll<HTMLInputElement>('input[name="skin"]').forEach(input=>input.onchange=()=>void run(async()=>{
  if(!input.checked)return;
  const previous=stationActive();
  state.settings.skin=input.value;
  applySettings();
  if(previous!==stationActive()){
   render();
   app.querySelector<HTMLInputElement>('.skin-card input:checked')?.focus({preventScroll:true});
  }else{
   const name=app.querySelector("#current-skin-name");
   if(name)name.textContent=t(selectedSkin(input.value).name);
  }
  if(!demo)await Service.saveSettings(state.settings);
 }));
 document.querySelectorAll<HTMLElement>("[data-restore-queue]").forEach(node=>node.onclick=()=>void run(()=>restoreQueue(node.dataset.restoreQueue!)));
 document.querySelectorAll<HTMLElement>("[data-delete-queue]").forEach(node=>node.onclick=()=>void run(async()=>{if(!demo)await Service.removeQueueSnapshot(node.dataset.deleteQueue!);state.queueHistory=state.queueHistory.filter(item=>item.id!==node.dataset.deleteQueue);render();}));
 document.querySelectorAll<HTMLElement>("[data-seek]").forEach(node=>node.onclick=()=>{const time=Number(node.dataset.seek);if(time>=0)seekPosition(time);});
 document.querySelectorAll<HTMLElement>("[data-link]").forEach(node=>node.onclick=()=>void run(async()=>{if(!demo)await Service.openLink(node.dataset.link!);}));
 document.querySelectorAll<HTMLElement>("[data-edit-server]").forEach(node=>node.onclick=()=>serverModal(state.profiles.find(p=>p.id===node.dataset.editServer)));
 document.querySelectorAll<HTMLElement>("[data-remove-server]").forEach(node=>node.onclick=()=>void run(async()=>{if(!confirm(t("Remove")+"?"))return;const id=node.dataset.removeServer!;if(!demo)await Service.removeProfile(id);state.profiles=state.profiles.filter(p=>p.id!==id);if(source===id){await loadSource("local");}else render();}));
 document.querySelector<HTMLInputElement>("#progress")!.oninput=e=>seekPosition(Number((e.target as HTMLInputElement).value));
 document.querySelector<HTMLInputElement>("#volume")!.oninput=e=>{const input=e.target as HTMLInputElement;audio.volume=Number(input.value);
  const mute=document.querySelector<HTMLButtonElement>(".station-volume [data-action=mute]");
  if(mute){
   audio.muted=otherAudio.muted=false;
   const silent=audio.volume===0;
   mute.innerHTML=playerIcon(silent?"muted":"volume");
   mute.title=t(silent?"Unmute":"Mute");mute.setAttribute("aria-label",mute.title);mute.setAttribute("aria-pressed",String(silent));
  }
  input.style.setProperty("--volume",`${audio.volume*100}%`);state.settings.volume=String(audio.volume);if(!demo)void Service.saveSettings(state.settings).catch(e=>toast(String(e)));};
 const language=document.querySelector<HTMLSelectElement>("#language");if(language)language.onchange=()=>void run(async()=>{setLanguage(language.value);state.settings.language=language.value;if(!demo)await Service.saveSettings(state.settings);render();});
 document.querySelectorAll<HTMLInputElement|HTMLSelectElement>("[data-setting]").forEach(node=>node.onchange=()=>void run(async()=>{if(!node.checkValidity()){node.reportValidity();return;}state.settings[node.dataset.setting!]=node instanceof HTMLInputElement&&node.type==="checkbox"?String(node.checked):node.value;if(node.dataset.setting==="equalizer"){setupEQ();await effects.resume();applyEQ();}applySettings();if(!demo)await Service.saveSettings(state.settings);if(node.dataset.setting!=="appearance")render();}));
 const sleep=document.querySelector<HTMLSelectElement>("#sleep");if(sleep)sleep.onchange=()=>{
  clearTimeout(timer);sleepMinutes=Number(sleep.value);sleepDeadline=sleepMinutes>0?Date.now()+sleepMinutes*60000:0;
  if(sleepDeadline){timer=setTimeout(()=>{sleepDeadline=0;sleepMinutes=0;pausePlayback();toast(t("Sleep timer finished"));},sleepMinutes*60000);toast(`${t("Sleep timer")} · ${sleepMinutes} ${t("minutes")}`);}
 };
 const online=document.querySelector<HTMLFormElement>("#online-search");if(online)online.onsubmit=e=>{
  e.preventDefault();onlineKeyword=String(new FormData(online).get("keyword")||"").trim();const keyword=onlineKeyword,destination=view,generation=++navigationGeneration;busy=true;error="";onlineError="";render();
  void(async()=>{try{if(destination==="radio"){const result=demo?songs:await Service.radio(keyword);if(generation===navigationGeneration){radioSongs=result;registerSongs(result);}}else{const result=demo?[]:await Service.searchPodcasts(keyword,getLanguage().startsWith("zh")?"CN":"US");if(generation===navigationGeneration)shows=result;}}catch(error){if(generation===navigationGeneration)onlineError=errorText(error);}finally{if(generation===navigationGeneration){busy=false;render();}}})();
 };

 document.querySelectorAll<HTMLElement>("[data-podcast]").forEach(node=>node.onclick=()=>{
  const show=[...(shows||[]),...state.podcasts].find(p=>p.id===node.dataset.podcast);if(!show)return;const generation=++navigationGeneration;busy=true;error="";render();
  void(async()=>{try{const result=demo?songs:await Service.podcastEpisodes(show);if(generation!==navigationGeneration)return;page=0;episodeSongs=result;registerSongs(result);backStack.push({view,search,scope:searchScope,scroll:contentScroll()});view="podcast:"+show.id;search="";}catch(error){if(generation===navigationGeneration)onlineError=errorText(error);}finally{if(generation===navigationGeneration){busy=false;render();}}})();
 });

 document.querySelectorAll<HTMLElement>("[data-subscribe]").forEach(node=>node.onclick=()=>void run(async()=>{const show=[...(shows||[]),...state.podcasts].find(p=>p.id===node.dataset.subscribe);if(!show)return;const enabled=!state.podcasts.some(p=>p.id===show.id);if(!demo)await Service.subscribe(show,enabled);state.podcasts=state.podcasts.filter(p=>p.id!==show.id);if(enabled)state.podcasts.push(show);render();}));
}

/** 用户选曲或暂停时取消旧过渡，避免旧动画覆盖新播放请求。 */
function cancelTransition(): void { playGeneration++;loadingTrack="";crossfading=false;otherAudio.pause();audio.volume=Math.min(1,Math.max(0,Number(state.settings.volume??"0.7")||0)); }
/** 在同一播放代次内进行淡入淡出；用户选曲时立即停止旧动画。 */
async function crossfadeTick(): Promise<void> {
 const seconds=Number(state.settings.crossfade||0);if(abEnd!==null||shuffle||repeat==="one"||!seconds||crossfading||audio.paused||!Number.isFinite(audio.duration)||audio.duration-audio.currentTime>seconds||current+1>=queue.length||demo)return;
 const generation=playGeneration;crossfading=true;const nextSong=queue[current+1];otherAudio.onended=null;otherAudio.ontimeupdate=null;otherAudio.src=mediaURL(`music://localhost/stream/${encodeURIComponent(nextSong.id)}`);otherAudio.volume=0;
 try {
  await ensureSong(nextSong);if(generation!==playGeneration)return;
  applyEQ();applyPlaybackSpeed();await effects.resume();if(generation!==playGeneration)return;
  await otherAudio.play();if(generation!==playGeneration)return;
  const started=performance.now();
  await new Promise<void>(resolve=>{const tick=()=>{if(generation!==playGeneration){resolve();return;}const ratio=Math.min((performance.now()-started)/(seconds*1000),1),volume=Number(state.settings.volume??"0.7");audio.volume=volume*(1-ratio);otherAudio.volume=volume*ratio;if(ratio<1&&!audio.paused)requestAnimationFrame(tick);else resolve();};tick();});
  if(generation!==playGeneration)return;
  audio.pause();[audio,otherAudio]=[otherAudio,audio];current++;listenedSeconds=0;lastListenPosition=audio.currentTime;playCountRecorded=false;applyEQ();attachAudio();lyrics="";if(Number.isFinite(audio.duration)&&audio.duration>0)nextSong.duration=audio.duration;await Service.recordPlay(nextSong);state.history=[nextSong,...state.history.filter(song=>song.id!==nextSong.id)].slice(0,500);syncNowPlaying();render();
  lyricsSong="";lyricRequest++;requestLyrics();
 }catch(e){if(generation===playGeneration)toast(String(e));}finally{if(generation===playGeneration)crossfading=false;}
}
/** 给当前音频对象挂载播放事件，切换音频实例后重新绑定。 */
function attachAudio(): void { audio.setAttribute("x-webkit-airplay","allow");audio.onended=()=>{if(!crossfading)void run(()=>repeat==="one"?play(current):next());};audio.ontimeupdate=()=>{trackListening();if(abStart!==null&&abEnd!==null&&audio.currentTime>=abEnd){audio.currentTime=abStart;lastListenPosition=abStart;}updateProgress();if(performance.now()-lastUpdate>1000){lastUpdate=performance.now();void crossfadeTick();}};audio.onerror=async()=>{
 const song=queue[current];
 if(!demo&&song&&await Service.needsOTP(song.profileID).catch(()=>false)){
  if(song===queue[current])promptDSMCode(song.profileID);
  return;
 }
 toast(t("Playback unavailable. Check the source and audio format."));
};audio.onplay=()=>syncNowPlaying();audio.onpause=()=>syncNowPlaying(); }
/** 启动桌面应用，浏览器演示必须显式使用 demo 参数。 */
async function start(): Promise<void> {
 restoreSkin();
 state.settings.skin=document.documentElement.dataset.skin||"station";
 setStationStyles(stationActive());
 observeSystemAppearance(()=>state.settings,startSpectrum);render();attachAudio();try{if(demo){demoState();applySettings();}else{platform=await Service.platform();
  if(platform==="darwin"){
   document.documentElement.dataset.platform=platform;
   refreshToolbar=nativeStationToolbar(app);
   refreshToolbar();
  }
  cloudSupported=await Service.cloudSupported();await refreshState();audio.volume=Math.min(1,Math.max(0,Number(state.settings.volume??"0.7")||0));source=state.settings.source||state.profiles[0]?.id||"local";if(source!=="local"&&(state.signedOut?.includes(source)||!state.profiles.some(profile=>profile.id===source)))source="local";registerSongs([...state.cached,...state.imports,...state.history,...state.playlists.flatMap(list=>list.songs),...state.favoriteSongs]);cachedSongs=await Service.downloads();songs=await Service.cachedLibrary(source);registerSongs(songs);restorePlayback();busy=false;render();const profile=source,generation=loadGeneration;void(async()=>{try{const result=await Service.songs(profile);if(generation===loadGeneration&&source===profile){songs=result;registerSongs(result);render();void loadStationGenres(profile,generation);}}catch(e){if(generation===loadGeneration&&source===profile&&!requiresDSMCode(profile,e))toast(songs.length?t("Using saved library. Server unavailable."):String(e));}})();}}catch(e){error=errorText(e);}finally{busy=false;render();}
 if(!demo&&platform==="darwin"&&cloudSupported&&state.settings.icloud==="true"){void run(async()=>{await Service.syncCloud();await refreshState();render();});setInterval(()=>{if(document.visibilityState==="visible")void run(async()=>{await Service.syncCloud();await refreshState();});},300000);}
 if(!demo){syncNowPlaying();events.playbackCommand.on(command=>void run(()=>action(command)));events.navigationCommand.on(destination=>void run(()=>navigate(destination)));events.seekCommand.on(position=>seekPosition(position));}
 window.addEventListener("pagehide",savePlayback);

 document.addEventListener("visibilitychange",startSpectrum);
 document.addEventListener("pointerdown",event=>{if(!(event.target as HTMLElement).closest(".track-menu"))closeTrackMenus();});
 window.addEventListener("resize",()=>closeTrackMenus());

 document.addEventListener("keydown",e=>{
  const dialog=document.querySelector<HTMLElement>(".modal-backdrop");
  if(dialog){
   if(e.key==="Escape"){e.preventDefault();closeModal();}
   if(e.key==="Tab"){const nodes=[...dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea,a[href]')];const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}
   return;
  }
  if(stationActive()&&e.key==="Escape"&&dismissAccountMenu(true)){e.preventDefault();return;}
  if(stationActive()&&e.key==="Escape"&&document.querySelector(".station-output[open]")){
   e.preventDefault();document.querySelector(".station-output")?.removeAttribute("open");
   document.querySelector<HTMLElement>(".station-output summary")?.focus();return;
  }
  if(e.key==="Escape"&&document.querySelector(".track-menu[open]")){e.preventDefault();closeTrackMenus(true);return;}
  const editing=(e.target as HTMLElement).matches("input,textarea,select,[contenteditable]");const shortcut=!editing?Object.entries(shortcuts(state.settings)).find(([,chord])=>chord===shortcutChord(e))?.[0]:undefined;if(shortcut&&!((e.target as HTMLElement).closest("button,a,summary")&&!e.metaKey&&!e.ctrlKey&&!e.altKey)){e.preventDefault();void run(()=>action(shortcut));return;}
  if(stationActive()&&shortcutChord(e)==="Primary+KeyB"&&(!editing||(e.target as HTMLElement).id==="search")){
   const toggle=app.querySelector<HTMLButtonElement>("#toggle-sidebar");
   if(toggle){e.preventDefault();if(!e.repeat)toggle.click();return;}
  }
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();document.querySelector<HTMLInputElement>("#search")?.focus();}else if((e.altKey&&["ArrowLeft","ArrowRight"].includes(e.key))&&!editing){e.preventDefault();void run(()=>action(e.key==="ArrowLeft"?"back":"forward"));}else if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="a"&&!editing){e.preventDefault();void run(()=>action("select-all"));}else if(e.key==="Escape"){if(document.querySelector(".modal-backdrop")){closeModal();return;}if(nowPlaying){nowPlaying=false;render();}}else if(e.code==="Space"&&!editing&&!(e.target as HTMLElement).closest("button,a,summary")){e.preventDefault();void run(()=>toggle());}});
}
void start();
