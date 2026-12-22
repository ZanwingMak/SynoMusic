import type { Song, Playlist } from "./mygo";
import { getLanguage, t } from "./i18n";
import { listeningStats, smartSongs } from "./collection";
import { artwork } from "./artwork";
import {continuous} from "./continuous";
import {defaultGenres} from "./genres";
import {fields,trackColumns,type Field} from "./columns";
import {catalog,type Entry} from "./catalog";
import {isFolder,trail,folderView} from "./folders";
import appIcon from "./icon.svg";
import {connectionMenu,accountStrip} from "./account-menu";
import {musicActions,musicActionMenu} from "./music-actions";
import {stationGlyph,playerIcon,trackSpeaker} from "./station-icons";
import type { StationContext } from "./main";

const playingMeter = `<span class="station-status" aria-hidden="true"><span class="station-meter"><i></i><i></i><i></i><i></i></span>${trackSpeaker}</span>`;

// Render from a snapshot. Window events, audio and native subscriptions belong to the runtime.
export function stationView(context:StationContext) {
 const {songs, view, cachedSongs, favoriteSongs, state, source, albumID,
  search, searchScope, builtInMixes, serverPlaylistName,
  serverPlaylists, shows, icon, h, selected, compactEmpty, shownSongs, uniqueAlbums, onlineKeyword,
  busy, error, onlineError, cover, queue, current, audio, duration, collectionShortcuts,
  activeDownload, downloadJobs, panel, tool, lyricToolbar, lyricContent, collectionDuration,
  settings, platform, miniPinned, backStack, forwardStack, player, collectionHeader, favoritesContent,
  customTrackOrder, artworkMode, globalSearch, familyRoute, groupSongs, collator,
  orderSongs, libraryDashboard, customSort, searchFields, layoutKey, songRating, directory,
  pins, sourceCounts, nav, stationTitles, serverGenres, genreMembers, matches, title, expanded,
  miniMode, ratings, collectionKeys, selectedPins, stationQueue, mediaURL, actionTracks,
  queueSelection, loadingTrack, repeat, shuffle, nowPlaying, expandedPlayer, resumePosition}=context;

 function libraryControls(): string {
  const smart=customTrackOrder();
  return `<div class="library-controls">${smart?`<span class="smart-badge">${icon("sparkles")}${t("Smart playlist")}</span><span class="smart-sort-hidden">`:""}<label>${t("Sort by")}<select id="sort-library">${[["default","Default order"],...Object.entries(fields)].map(([value,label])=>`<option value="${value}" ${(state.settings["station.librarySort"]||"default")===value?"selected":""}>${t(label)}</option>`).join("")}</select></label><button class="icon-button" data-action="sort-direction" title="${h(t(state.settings["station.sortDescending"]==="true"?"Descending":"Ascending"))}" aria-label="${h(t("Reverse sort"))}">${icon(state.settings["station.sortDescending"]==="true"?"arrow-down-wide-narrow":"arrow-up-wide-narrow")}</button>${smart?"</span>":""}<span class="selection-count">${selected.size?`${selected.size} ${t("Selected")}`:""}</span><button class="button subtle" data-action="select-all">${t("Select all")}</button><button class="button subtle" data-action="clear-selection" ${selected.size?"":"hidden"}>${t("Clear selection")}</button></div>`;
 }

 function statisticsContent():string {
  const stats=listeningStats(songs,state.stats);
  return `<div class="page-heading"><p class="eyebrow">${t("Your listening")}</p><h1>${t("Listening stats")}</h1></div><div class="stats-summary"><div><strong>${stats.plays}</strong><span>${t("Play count")}</span></div><div><strong>${stats.rated}</strong><span>${t("Rated tracks")}</span></div><div><strong>${state.favorites.length}</strong><span>${t("Favorites")}</span></div></div><div class="section-title"><h2>${t("Most played")}</h2></div>${shownSongs.length?songTable(shownSongs):`<p class="muted">${t("Listening statistics start from this update.")}</p>`}`;
 }

 function mixesContent():string {
  const recentSupported=["local","synologyAudioStation","jellyfin","emby","plex"].includes(source==="local"?"local":state.profiles.find(profile=>profile.id===source)?.providerType||"");
  const needle=search.trim().toLocaleLowerCase();
  const mixes=builtInMixes.filter(([id,label,description])=>(id!=="added"||recentSupported)&&(!needle||`${t(label)} ${t(description)}`.toLocaleLowerCase().includes(needle)));
  return `<div class="page-heading"><p class="eyebrow">${t("A mix for every moment")}</p><h1>${t("Smart mixes")}</h1><p>${t("Built from your music, listening and ratings.")}</p><div class="actions"><button class="button" data-action="new-smart-playlist">${icon("plus")}${t("New smart playlist")}</button></div></div>${!artworkMode()?catalog("mixes",mixes.map(([id,label,description,name])=>({label:t(label),action:catalogTarget("mix:"+id),image:icon(name),values:{name:t(label),description:t(description)}})),h):`<div class="mix-grid">${mixes.map(([id,label,description,name])=>`<button class="mix-card" data-view="mix:${id}">${icon(name)}<strong>${t(label)}</strong><p>${t(description)}</p><small>${t("View tracks")}${icon("arrow-up-right")}</small></button>`).join("")}</div>`}${mixes.length?"":compactEmpty("search-x","No results","Try another search or connect another music source.")}`;
 }

 function historyContent():string {
  return `<div class="page-heading"><p class="eyebrow">${t("Recently played")}</p><h1>${t("History")}</h1><div class="actions"><button class="button" data-action="clear-history" ${state.history.length||state.queueHistory.length?"":"disabled"}>${t("Clear history")}</button></div></div><div class="section-title"><h2>${t("Queue history")}</h2></div><p class="audio-note muted">${t("Restore a queue to continue from its saved track and position.")}</p>${!artworkMode()?queueList():`<div class="history-queues">${state.queueHistory.map(snapshot=>`<div class="history-queue"><button class="history-restore" data-restore-queue="${h(snapshot.id)}" aria-label="${h(`${t("Restore queue")} · ${snapshot.title}`)}">${icon("list-music")}<span><strong>${h(snapshot.title)}</strong><small>${snapshot.songs.length} ${t("Tracks")} · ${h(new Date(snapshot.createdAt).toLocaleString(getLanguage()))}</small></span>${icon("play")}</button><button class="icon-button" data-delete-queue="${h(snapshot.id)}" aria-label="${h(t("Remove queue history"))}">${icon("x")}</button></div>`).join("")}</div>${state.queueHistory.length?"":`<p class="muted audio-note">${t("Previous queues appear here when you start a different collection.")}</p>`}<div class="section-title"><h2>${t("Recently played")}</h2></div>`}${shownSongs.length?`${libraryControls()}${songTable(shownSongs)}`:compactEmpty("history",search?"No results":"No listening history yet",search?"Try another search or connect another music source.":"Play some music to build this mix.")}`;
 }

 function searchResults(): string {
  const all=searchScope==="library";
  const artists=all||searchScope==="artist"?artistCards(shownSongs,true):null;
  const albums=all||searchScope==="album"?uniqueAlbums(shownSongs.filter(song=>matches(song.album))):[];
  const playlists=all||searchScope==="playlist"?state.playlists.filter(p=>matches(p.name)):[];
  function group(name:string,count:number,cards:string){
   if(!count)return "";
   return `<div class="section-title"><h2>${t(name)} <small>${count}</small></h2></div>${cards}`;
  }
  const groups=group("Artists",artists?.total||0,artists?.html||"")+
   group("Albums",albums.length,artworkMode()?`<div class="album-grid">${continuous(albums,albumCard)}</div>`:albumList(albums))+
   group("Playlists",playlists.length,artworkMode()?`<div class="album-grid">${playlists.map(p=>`<button class="album-card" data-view="playlist:${h(p.id)}"><div class="playlist-art">${icon("list-music")}</div><strong>${h(p.name)}</strong></button>`).join("")}</div>`:playlistList(playlists));
  return `<div class="result-sections">${groups}${shownSongs.length?`<div class="section-title"><h2>${t("Tracks")} <small>${shownSongs.length}</small></h2></div>${libraryControls()}${songTable(shownSongs)}`:groups?"":compactEmpty("search-x","No results","Try another search or connect another music source.")}</div>`;
 }

 function onlineContent(): string {
  const podcast=view==="podcasts",items=shows??state.podcasts;
  const heading=`<div class="page-heading"><p class="eyebrow">${podcast?"ON DEMAND":"ON AIR"}</p><h1>${t(podcast?"Podcasts":"Radio")}</h1></div><form id="online-search" class="online-search"><input name="keyword" value="${h(onlineKeyword)}" aria-label="${h(t(podcast?"Search podcasts":"Search radio"))}" placeholder="${h(t(podcast?"Search podcasts":"Search radio"))}" required><button class="button primary" type="submit" ${busy?"disabled":""} aria-label="${h(t("Search"))}">${icon(busy?"loader-circle":"search")}</button></form>`;
  if(busy)return heading+`<p class="muted" role="status">${t("Fetching your music…")}</p>`;
  if(error||onlineError)return heading+`<p class="form-error" role="alert">${h(error||onlineError)}</p><button class="button" data-action="refresh">${t("Refresh")}</button>`;
  if(podcast&&items.length&&!artworkMode()){
   return heading+catalog("podcasts",items.map(p=>({
    label:p.title,action:`data-podcast="${h(p.id)}"`,
    image:`<img src="${h(p.artworkURL||artwork(p.title))}" data-cover="${h(p.title)}" alt="">`,
    values:{name:p.title,author:p.author},
    trailing:`<button class="button subtle" data-subscribe="${h(p.id)}">${t(state.podcasts.some(item=>item.id===p.id)?"Subscribed":"Subscribe")}</button>`
   })),h);
  }
  if(podcast)return heading+(items.length?`<div class="podcast-grid">${items.map(p=>`<article class="podcast-card"><img src="${h(p.artworkURL||artwork(p.title))}" data-cover="${h(p.title)}" alt=""><h3>${h(p.title)}</h3><p>${h(p.author)}</p><div><button class="button" data-podcast="${h(p.id)}">${t("Episodes")}</button><button class="button subtle" data-subscribe="${h(p.id)}">${t(state.podcasts.some(item=>item.id===p.id)?"Subscribed":"Subscribe")}</button></div></article>`).join("")}</div>`:`<p class="muted">${t(shows===null?"Search for a podcast to get started.":"No results")}</p>`);
  return heading+(shownSongs.length?songTable(shownSongs):`<p class="muted">${t("No results")}</p>`);
 }

 function content(): string {
  if(view==="settings"&&!search)return settings();
  if(busy)return `<div class="page-heading"><p class="eyebrow">SYNO / MUSIC</p><h1>${h(title())}</h1></div><div class="loading-grid" role="status" aria-label="${h(t("Fetching your music…"))}">${Array(8).fill('<div class="skeleton"></div>').join("")}</div>`;
  if(error)return `<div class="empty-state">${icon("wifi-off")}<h2>${t("Unable to load music")}</h2><p>${h(error)}</p><button class="button primary" data-action="refresh">${t("Retry")}</button></div>`;
  if(ratings.size&&!shownSongs.length)return `<div class="empty-state"><h2>${t("No results")}</h2><button class="button" data-action="clear-ratings">${t("Clear filter")}</button></div>`;
  if(globalSearch())return searchResults();
  const family=familyRoute(view);
  if(family)return familyContent(family.name,family.artist,family.album);
  if(ratings.size&&view==="library"&&!search)return libraryControls()+songTable(shownSongs);
  if(isFolder(view))return folderContent();
  if(view==="mixes")return mixesContent();
  if(view==="history")return historyContent();
  if(view==="favorites")return favoritesContent(libraryControls,songTable);
  if(view==="statistics")return statisticsContent();
  if(view==="duplicates")return `<div class="page-heading"><h1>${t("Possible duplicates")}</h1><p>${t("Matches use title, artist and similar duration. Original files are preserved.")}</p></div>${shownSongs.length?`${libraryControls()}${songTable(shownSongs)}`:`<p class="muted">${t("No duplicate candidates")}</p>`}`;
  if(view==="radio"||view==="podcasts")return onlineContent();
  if(view==="user-radio"||view==="favorite-radio"){
   if(shownSongs.length)return songTable(shownSongs);
   return `<div class="empty-state">${icon("radio")}<h2>${h(title())}</h2>${view==="user-radio"?`<button class="button" data-action="add-station">${t("Add station")}</button>`:`<button class="button" data-view="radio">${t("Radio")}</button>`}</div>`;
  }


  if(view==="server-playlists"){const matches=serverPlaylists.filter(playlist=>serverPlaylistName(playlist.name).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));return `<div class="page-heading"><p class="eyebrow">${h(t("Music source"))}</p><h1>${t("Server playlists")}</h1></div>${!artworkMode()&&matches.length?catalog("serverPlaylists",matches.map(p=>({label:serverPlaylistName(p.name),action:catalogTarget("server-playlist:"+p.id),image:icon("list-music"),values:{name:serverPlaylistName(p.name),tracks:p.count}})),h):`<div class="album-grid">${matches.length?"":compactEmpty("list-music","No server playlists","Server playlists appear here after connecting a supported music source.")} ${matches.map(p=>`<button class="album-card" data-view="server-playlist:${h(p.id)}"><div class="playlist-art">${icon("list-music")}</div><h3>${h(serverPlaylistName(p.name))}</h3><p>${p.count} ${t("Tracks")}</p></button>`).join("")}</div>`}`;}
  if(view==="composers"){
   const groups=[...groupSongs(shownSongs,s=>s.composer||"")].sort(([a],[b])=>collator.compare(a,b));
   const rows=groups.map(([name,items])=>({
    label:name||t("Unknown composer"),action:catalogTarget("composer:"+name),image:catalogImage(items[0]),
    values:{composer:name||t("Unknown composer"),...collectionTotals(items)}
   }));
   return (artworkMode()?`<div class="album-grid">${continuous(rows,row=>`<button class="album-card" ${row.action}>${row.image}<strong>${h(row.label)}</strong></button>`)}</div>`:catalog("composers",rows,h));
  }
  if(view==="genres"){
   const genres=[...new Map(shownSongs.filter(song=>song.genre).map(song=>[song.genre,song]))].sort(([a],[b])=>collator.compare(a,b));
   if(genres.length&&!artworkMode()){
    const grouped=groupSongs(shownSongs,s=>s.genre);
    return catalog("genres",genres.map(([name,song])=>({
     label:name,action:catalogTarget("genre:"+name),image:catalogImage(song),
     values:{genre:name,...collectionTotals(grouped.get(name)!)}
    })),h);
   }
   return genres.length?`<div class="album-grid">${continuous(genres,([name,song])=>`<button class="album-card" data-view="genre:${h(name)}"><img loading="lazy" src="${h(cover(song))}" data-cover="${h(name)}" alt=""><strong>${h(name)}</strong></button>`)}</div>`:compactEmpty("tags","No matching tracks","No genre tags found in this collection.");
  }
  if(view==="playlists"){const matches=state.playlists.filter(playlist=>playlist.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())),showFavorites=!search||t("Favorites").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());return `<div class="page-heading"><p class="eyebrow">MADE BY YOU</p><h1>${t("Playlists")}</h1><div class="actions"><button class="button primary" data-action="new-playlist">${icon("plus")}${t("Create playlist")}</button><button class="button" data-action="new-smart-playlist">${icon("sparkles")}${t("New smart playlist")}</button><button class="button" data-action="import-playlist">${icon("import")}${t("Import playlist")}</button></div></div>${!artworkMode()&&(matches.length||showFavorites)?playlistList(matches,showFavorites):`<div class="album-grid">${!matches.length&&!showFavorites?compactEmpty("search-x","No results","Try another search or connect another music source."):""}${showFavorites?`<button class="album-card favorites-card" data-view="favorites"><div class="playlist-art">${icon("heart")}</div><strong>${t("Favorites")}</strong><span>${favoriteSongs().length} ${t("Tracks")}</span></button>`:""}${matches.map(p=>`<button class="album-card" data-view="playlist:${h(p.id)}"><img src="${artwork(p.name)}" alt=""><strong>${h(p.name)}</strong><span>${p.smart?`${icon("sparkles")} ${t("Smart playlist")}`:`${p.songs.length} ${t("All songs").toLowerCase()}`}</span></button>`).join("")}</div>`}`;}
  if(!shownSongs.length&&!search&&view.startsWith("playlist:")&&!state.playlists.find(item=>item.id===view.slice(9))?.smart)return `<div class="page-heading"><h1>${h(title())}</h1><p class="muted">${t("This playlist is empty")}</p><div class="actions"><button class="button primary" data-view="songs">${t("Browse your own collection")}</button><button class="button" data-action="export-playlist">${t("Export playlist")}</button><button class="button" data-action="rename-playlist">${t("Rename playlist")}</button><button class="button" data-action="delete-playlist">${t("Remove")}</button></div></div>`;
  if(!shownSongs.length&&!search&&["downloads","favorites","history"].includes(view))return `<div class="empty-state">${icon(view==="downloads"?"download":view==="favorites"?"heart":"history")}<h1>${h(title())}</h1><p>${t(view==="downloads"?"No downloads yet":view==="favorites"?"No favorites yet":"No listening history yet")}</p><button class="button" data-view="songs">${t("Browse your own collection")}</button></div>`;
  if(!shownSongs.length&&(view==="shared"||view.startsWith("server-playlist:")))return `<div class="page-heading"><h1>${h(title())}</h1><p class="muted">${t("This playlist is empty")}</p></div>`;
  if(!shownSongs.length&&view.startsWith("playlist:")&&state.playlists.find(item=>item.id===view.slice(9))?.smart)return `<div class="page-heading"><h1>${h(title())}</h1><p>${t("No matching tracks")}</p><div class="actions"><button class="button primary" data-action="edit-smart-playlist">${t("Edit smart playlist")}</button><button class="button" data-action="export-playlist">${t("Export playlist")}</button><button class="button" data-action="delete-playlist">${t("Remove")}</button></div></div>`;
  if(!shownSongs.length&&view.startsWith("mix:"))return `<div class="page-heading"><p class="eyebrow">${t("Smart mixes")}</p><h1>${h(title())}</h1></div>${compactEmpty("list-music","No matching tracks",view==="mix:rated"?"Rate tracks four stars or higher to build this mix.":view==="mix:recent"||view==="mix:frequent"?"Play some music to build this mix.":view==="mix:downloaded"?"No downloads yet":"No recent additions with a known date.")}<button class="button" data-view="mixes">${t("Back to mixes")}</button>`;
  if(!shownSongs.length)return `<div class="empty-state">${icon(search?"search-x":"disc-3")}<p class="eyebrow">YOUR OWN MUSIC, EVERYWHERE</p><h1>${t(search?"No results":"No music yet")}</h1><p>${t(search?"Try another search or connect another music source.":"Connect your server or import a music folder to get started.")}</p><div class="actions"><button class="button primary" data-action="server">${icon("plus")}${t("Connect a server")}</button><button class="button" data-action="import">${icon("folder-open")}${t("Import music")}</button><button class="button" data-action="import-files">${icon("file-audio")}${t("Import audio files")}</button></div><span class="free-message">${icon("heart")}${t("All features. Always free.")}</span></div>`;
  const albums=uniqueAlbums(shownSongs);
  if(view==="library"&&!search)return libraryHome(albums);
  if(view==="albums")return `<div class="page-heading"><p class="eyebrow">${t("Browse by album")}</p><h1>${t("Albums")} <small>${albums.length}</small></h1></div>${artworkMode()?`${libraryControls()}<div class="album-grid">${continuous(albums,albumCard)}</div>`:albumList(albums)}`;
  if(view==="artists"){
   const artists=artistCards(shownSongs);
   return artists.html;
  }
  if(view.startsWith("album:")||view.startsWith("artist:"))return `${collectionHeader(title,albumCard)}${libraryControls()}${songTable(shownSongs)}`;
  return `<div class="page-heading"><p class="eyebrow">${view==="history"?t("Recently played"):t("Browse your own collection")}</p><h1>${h(title())} <small>${shownSongs.length}</small></h1><div class="actions">${view==="local"?`<button class="button" data-action="import-files">${icon("file-audio")}${t("Import audio files")}</button><button class="button" data-action="import">${icon("folder-open")}${t("Import music")}</button>`:""}<button class="button primary" data-action="play-all">${icon("play")}${t("Play all")}</button><button class="button" data-action="shuffle-all">${icon("shuffle")}${t("Shuffle")}</button>${selected.size?`<button class="button" data-action="add-selected">${icon("list-plus")}${t("Add selected to playlist")} (${selected.size})</button>`:""}${view==="history"?`<button class="button" data-action="clear-history">${t("Clear history")}</button>`:""}${view.startsWith("playlist:")?`<button class="button" data-action="rename-playlist">${icon("pencil")}${t("Rename playlist")}</button><button class="button" data-action="export-playlist">${icon("export")}${t("Export playlist")}</button>${state.playlists.find(item=>item.id===view.slice(9))?.smart?`<button class="button" data-action="edit-smart-playlist">${icon("sparkles")}${t("Edit smart playlist")}</button>`:""}<button class="button" data-action="delete-playlist">${icon("trash-2")}${t("Remove")}</button>`:""}</div></div>${libraryControls()}${songTable(shownSongs)}`;
 }

 function libraryHome(albums: Song[]): string {
  const recent=state.history.filter(song=>song.profileID===source);
  const song=featuredSong();
  const isCurrent=queue[current]?.id===song.id,playing=isCurrent&&!audio.paused;
  const history=recent.filter(item=>item.id!==song.id).slice(0,3);
  const suggestions=!history.length;
  const tracks=suggestions?albums.slice(0,4).filter(item=>albumID(item)!==albumID(song)).slice(0,3):history;
  const target=suggestions?"songs":"history";
  return `<div class="library-home"><div class="library-overview">
  <section class="library-session" aria-label="${h(t("Continue listening"))}"><div class="session-feature"><button class="session-art" data-listen="${h(song.id)}" aria-label="${h(t(playing?"Pause":"Play")+" · "+song.title)}"><img src="${h(cover(song))}" data-cover="${h(song.album)}" alt="${h(song.album||song.title)}"><span>${icon(playing?"pause":"play")}</span></button><div class="session-copy"><p class="session-caption">${isCurrent?t(playing?"Now playing":"Continue listening"):t(recent.length?"Continue listening":"From your library")}</p><h2>${h(song.title)}</h2><button class="session-artist" data-song-source="${h(song.profileID)}" data-view="artist:${h(song.artist)}">${h(song.artist||t("Unknown artist"))}</button><p class="session-album">${h(song.album)}</p><div class="session-bottom"><button class="button session-play" data-listen="${h(song.id)}">${icon(playing?"pause":"play")}${t(playing?"Pause":"Play")}</button><span class="session-format">${song.codec?`<span>${h(song.codec.toUpperCase())}</span>`:""}<span>${duration(song.duration)}</span></span></div></div></div>
  <div class="session-history"><div class="session-history-heading"><h3>${t(suggestions?"More to explore":"Recently played")}</h3><button class="icon-button" data-view="${target}" aria-label="${h(t(suggestions?"All songs":"History"))}">${icon("arrow-up-right")}</button></div>${tracks.length?tracks.map(item=>`<button class="session-track" data-listen="${h(item.id)}"><span class="session-track-art"><img src="${h(cover(item))}" data-cover="${h(item.album)}" alt="">${icon("play")}</span><span><strong>${h(item.title)}</strong><small>${h(item.artist)}</small></span><time>${duration(item.duration)}</time></button>`).join(""):`<p class="session-empty">${t("No listening history yet")}</p>`}</div></section></div>
  ${myPins()+recommendedGenres()}${collectionShortcuts()}<div class="section-title"><h2>${t("Albums")}</h2><button data-view="albums">${t("See all")}${icon("chevron-right")}</button></div>${artworkMode()?`<div class="album-grid">${albums.slice(0,12).map(albumCard).join("")}</div>`:albumList(albums,0,12)}<div class="section-title favorites-heading"><h2>${t("Favorites")}</h2><button data-view="favorites">${t("See all")}${icon("chevron-right")}</button></div>${favoriteSongs().length?songTable(orderSongs(favoriteSongs().slice(0,5))):compactEmpty("heart","No favorites yet","Mark tracks with a heart to find them here.")}</div>`;
 }

 function albumCard(song: Song): string {return albumTile(song,"album:");}

 function trackControls(song:Song,index:number,tiles:boolean):string {
  const active=queue[current]?.id===song.id;
  const number=view.startsWith("album:")&&song.trackNumber||index+1;
  const check=`<input type="checkbox" data-select="${h(song.id)}" ${selected.has(song.id)?"checked":""} aria-label="${h(song.title)}">`;
  if(tiles)return `<label class="track-number">${active?playingMeter:`<span>${number}</span>`}${check}</label>`;
  const start=active?'data-action="toggle"':`data-play="${h(song.id)}"`;
  return `<label class="station-track-check">${check}</label>
   <span class="station-index">${number}</span>
   <div class="station-control-slot${loadingTrack===song.id?" loading":""}">
    ${active?playingMeter:""}
    <button class="station-track-play" ${start} aria-label="${h(t("Play")+" · "+song.title)}">${playerIcon("play")}</button>
    ${active?`<button class="station-track-stop" data-action="stop" aria-label="${h(t("Stop")+" · "+song.title)}">${playerIcon("stop")}</button>`:""}
   </div>`;
 }

 function songTable(list: Song[]): string {
  const editable=!globalSearch()&&!ratings.size&&view.startsWith("playlist:")&&!state.playlists.find(item=>item.id===view.slice(9))?.smart;
  const tiles=artworkMode()&&!libraryDashboard();
  const visible:Field[]=tiles?["title"]:trackColumns.columns();
  const headerRow=tiles?"":customTrackOrder()?trackColumns.header(customSort.key,customSort.descending):trackColumns.header(state.settings["station.librarySort"],state.settings["station.sortDescending"]==="true");
  const largest=view.startsWith("album:")?list.reduce((max,song)=>Math.max(max,song.trackNumber||0),list.length):list.length;
  const indexWidth=Math.max(32,10+String(largest).length*8);
  return `<div class="song-table ${tiles?"track-tiles":"track-list"} ${editable?"editable-playlist":""}" data-columns="track" style="--columns:${trackColumns.grid()};--index-width:${indexWidth}px">${headerRow}${continuous(list,(song,i)=>`<div class="song-row ${queue[current]?.id===song.id?"playing":""}" data-song-id="${h(song.id)}" ${editable?'data-reorderable="true"':""}>${trackControls(song,i,tiles)}${visible.map(k=>trackCell(song,k)).join("")}<div class="song-actions">${editable?`<button class="icon-button reorder-handle" data-reorder aria-label="${h(t("Reorder"))}">${icon("grip-vertical")}</button>`:""}<button class="icon-button ${state.favorites.includes(song.id)?"hearted":""}" data-favorite="${h(song.id)}" aria-pressed="${state.favorites.includes(song.id)}" aria-label="${h(t(state.favorites.includes(song.id)?"Unlike song":"Like song"))}">${icon("heart")}</button><details class="track-menu"><summary aria-label="${h(t("More actions"))}">${icon("ellipsis")}</summary><div><button data-queue="${h(song.id)}">${icon("list-start")}${t("Play next")}</button><button data-queue-last="${h(song.id)}">${icon("list-end")}${t("Add to queue")}</button><button data-add="${h(song.id)}">${icon("list-plus")}${t("Add to playlist")}</button><button data-view="artist:${h(song.artist)}" data-song-source="${h(song.profileID)}" ${!song.artist||["radio","podcast"].includes(song.profileID)?"disabled":""}>${icon("mic-2")}${t("Go to artist")}</button><button data-info="${h(song.id)}">${icon("info")}${t("Song information")}</button>${song.profileID==="local"?`<button data-reveal="${h(song.id)}">${icon("folder-open")}${t("Show in file manager")}</button><button data-remove-local="${h(song.id)}">${icon("list-minus")}${t("Remove from library")}</button>`:""}${view==="downloads"?`<button data-remove-download="${h(song.id)}">${icon("trash-2")}${t("Remove download")}</button>`:!["local","radio"].includes(song.profileID)?`<button data-download="${h(song.id)}" ${cachedSongs.some(item=>item.id===song.id)||activeDownload===song.id||downloadJobs.includes(song.id)?"disabled":""}>${icon("download")}${t(cachedSongs.some(item=>item.id===song.id)?"Downloaded":activeDownload===song.id||downloadJobs.includes(song.id)?"Downloading…":"Download")}</button>`:""}${editable?`<button data-playlist-remove="${h(song.id)}">${icon("list-minus")}${t("Remove from playlist")}</button>`:""}</div></details></div></div>`)}</div>`;
 }

 function sidePanel(): string {
  return `<aside class="detail-panel ${panel==="lyrics"?"lyrics-panel":""}"><div class="panel-heading"><h3>${t(panel==="lyrics"?"Lyrics":"Queue")}</h3>${tool("close-panel","x","Close")}</div>${panel==="lyrics"?`${lyricToolbar()}<div class="lyrics-content" style="--lyric-size:${Number(state.settings.lyricSize)||24}px">${lyricContent()}</div>`:`<div class="queue-summary"><p>${queue.length} ${t("Tracks")} · ${collectionDuration(queue)}</p><div class="actions"><button class="button subtle" data-action="save-queue" ${queue.length?"":"disabled"}>${t("Save as playlist")}</button><button class="button subtle" data-action="clear-queue" ${queue.length?"":"disabled"}>${t("Clear")}</button></div></div><div class="queue-list">${queue.length?continuous(queue,(song,i)=> `<div class="queue-row ${i===current?"current":""}" data-queue-row="${i}"><button class="queue-item" data-queue-index="${i}"><img loading="lazy" src="${h(cover(song))}" data-cover="${h(song.album)}" alt=""><span><strong>${h(song.title)}</strong><small>${h(song.artist)} · ${duration(song.duration)}</small></span>${i===current?playingMeter:""}</button><div class="queue-actions"><button class="icon-button reorder-handle" data-reorder aria-label="${h(t("Reorder"))}">${icon("grip-vertical")}</button><button class="icon-button" data-queue-edit="up" data-index="${i}" ${i===0?"disabled":""} aria-label="${h(t("Move up"))}">${icon("chevron-up")}</button><button class="icon-button" data-queue-edit="down" data-index="${i}" ${i+1===queue.length?"disabled":""} aria-label="${h(t("Move down"))}">${icon("chevron-down")}</button><button class="icon-button" data-queue-edit="remove" data-index="${i}" aria-label="${h(t("Remove from queue"))}">${icon("x")}</button></div></div>`):`<p class="muted">${t("Queue is empty")}</p>`}</div>`}</aside>`;
 }

 function panelIcon(name:string){return stationGlyph(name)||icon(name);}

 function queueList(){
  return catalog("queues",state.queueHistory.map(q=>({
   label:t("Restore queue")+" · "+q.title,action:`data-restore-queue="${h(q.id)}"`,image:icon("list-music"),
   values:{name:q.title,date:q.createdAt,...totals(q.songs)},
   trailing:`<button class="icon-button" data-delete-queue="${h(q.id)}" aria-label="${h(t("Remove queue history"))}">${icon("x")}</button>`
  })),h);
 }

 function searchBox() {
  const label=t(searchFields[searchScope]);
  const scope=`<details class="track-menu station-search">
   <summary title="${h(t("Advanced search"))}" aria-label="${h(t("Advanced search"))}">${icon("search")}</summary>
   <div role="menu">${Object.entries(searchFields).map(([id,name])=>`${id==="playlist"?"<hr>":""}<button type="button" role="menuitemradio" aria-checked="${id===searchScope}" data-scope="${id}" ${id==="page"&&view==="settings"?"disabled":""}><span class="station-check"></span>${t(name)}</button>`).join("")}</div>
  </details>`;
  return `<div class="catalog-search"><div class="search-field">${scope}
  <input id="search" aria-label="${h(t("Search your library"))}" type="search" value="${h(search)}" placeholder="${h(searchScope==="library"?t("Search"):label)}" autocomplete="off">
  ${!search?`<kbd>${platform==="windows"?"Ctrl":"⌘"} K</kbd>`:""}</div>
  ${searchScope!=="library"&&search?`<button data-action="clear-scope">${h(label)} ${icon("x")}</button>`:""}</div>`;
 }

 function layoutPicker() {
  if(!layoutKey())return "";
  return `<div class="layout-picker">${["List","Artwork"].map((label,i)=>`<button data-layout="${label.toLowerCase()}" aria-pressed="${artworkMode()===Boolean(i)}" title="${h(t(label))}" aria-label="${h(t(label))}">${panelIcon(i?"grid-2x2":"list")}</button>`).join("")}</div>`;
 }

 function catalogImage(song:Song){
  return `<img loading="lazy" src="${h(cover(song))}" data-cover="${h(song.album)}" alt="">`;
 }

 function catalogTarget(view:string){
  return `data-view="${h(view)}"`;
 }

 function totals(items:Song[]){
  const rated=items.map(s=>songRating(s.id)).filter(Boolean);
  const average=rated.length?Math.round(rated.reduce((sum,n)=>sum+n,0)/rated.length):0;
  return {average,tracks:items.length,duration:items.reduce((sum,s)=>sum+(s.duration||0),0)};
 }

 function albumList(albums:Song[],start=0,end?:number,prefix="album:",tracks=songs){
  if(!albums.length)return "";
  const grouped=groupSongs(tracks,albumID);
  return catalog("albums",albums.map(song=>{
   const id=albumID(song),label=song.album||song.title;
   return {label,action:catalogTarget(prefix+id),image:catalogImage(song),
    values:{album:label,artist:song.albumArtist||song.artist,year:song.year||"",genre:song.genre,...totals(grouped.get(id)||[song])}};
  }),h,start,end);
 }

 function playlistList(playlists:Playlist[],favorites=false,end?:number){
  const downloads=new Set(cachedSongs.map(s=>s.id));
  const rows:Entry[]=playlists.map(p=>{
   const items=p.smart?(p.smart.sourceID===source?smartSongs(songs,p.smart,state.stats,state.favorites,downloads):undefined):p.songs;
   return {label:p.name,action:catalogTarget("playlist:"+p.id),image:icon(p.smart?"sparkles":"list-music"),
    values:{name:p.name,type:t(p.smart?"Smart playlist":"Playlist"),...items&&collectionTotals(items)}};
  });
  if(favorites)rows.unshift({label:t("Favorites"),action:catalogTarget("favorites"),image:icon("heart"),
   values:{name:t("Favorites"),type:t("Favorites"),...collectionTotals(favoriteSongs())}});
  return catalog("playlists",rows,h,0,end);
 }

 function collectionTotals(items:Song[]){
  return {...totals(items),albums:new Set(items.map(albumID)).size,artists:new Set(items.map(s=>s.artist).filter(Boolean)).size};
 }

 function artistCards(list:Song[],filter=false,prefix="artist:") {
  const destination=(name:string)=>prefix+(prefix==="artist:"?name:encodeURIComponent(name));
  const artists=new Map<string,Song[]>();
  for(const song of list){
   const names=filter?[...new Set([song.artist,song.albumArtist].filter((n):n is string=>!!n&&matches(n)))]:[song.artist||""];
   for(const name of names){
    if(!artists.has(name))artists.set(name,[]);
    artists.get(name)!.push(song);
   }
  }
  const sorted=[...artists].sort(([a],[b])=>collator.compare(a,b));
  const html=artworkMode()?`<div class="album-grid">${continuous(sorted,([name,items])=>`<button class="album-card" data-view="${h(destination(name))}"><img loading="lazy" src="${h(cover(items[0]))}" data-cover="${h(name)}" alt=""><strong>${h(name||t("Unknown artist"))}</strong><span>${items.length} ${t("Tracks")}</span></button>`)}</div>`:
   catalog("artists",sorted.map(([name,items])=>{
    const label=name||t("Unknown artist");
    return {label,action:catalogTarget(destination(name)),image:catalogImage(items[0]),
     values:{artist:label,...totals(items),albums:new Set(items.map(albumID)).size}};
   }),h);
  return {total:sorted.length,html};
 }

 function folderChildren(){
  return directory.children.filter(c=>!search||matches(c.name));
 }

 function folderContent() {
  const path=trail(view),children=folderChildren(),total=children.length+shownSongs.length;
  const crumbs=[{id:"",name:t("Folders")},...path].map((part,i)=>`<button data-view="${h(folderView(path.slice(0,i)))}" title="${h(part.name)}">${h(part.name)}</button>`).join(icon("chevron-right"));
  const folders=artworkMode()?continuous(children,child=>{
   const art=child.cover?`<img loading="lazy" src="${h(cover(child.cover))}" alt="">`:icon("folder");
   return `<button class="folder-row" data-view="${h(folderView([...path,{id:child.id,name:child.name}]))}"><span class="folder-image">${art}</span><strong>${h(child.name)}</strong><small>${child.count?child.count+" "+t("Tracks"):""}</small>${icon("chevron-right")}</button>`;
  }):catalog("folders",children.map(child=>({
   label:child.name,action:catalogTarget(folderView([...path,{id:child.id,name:child.name}])),
   image:`<span class="folder-image">${icon("folder")}</span>`,
   values:{name:child.name,tracks:child.count,type:t("Folder")},trailing:icon("chevron-right")
  })),h);
  return `<div class="folder-path">${path.length?`<button class="icon-button" data-view="${h(folderView(path.slice(0,-1)))}" title="${t("Parent folder")}" aria-label="${t("Parent folder")}">${icon("arrow-up")}</button>`:""}${crumbs}
  ${shownSongs.length?`<button class="button primary" data-action="play-all">${icon("play")}${t("Play all")}</button>`:""}</div>
  ${folders?`<div class="folders">${folders}</div>`:""}${shownSongs.length?songTable(shownSongs):""}
  ${total?"":compactEmpty("folder","No matching tracks",search?"Try another search or connect another music source.":path.length?"Empty folder":"Folder information is unavailable for this music source.")}`;
 }

 function featuredSong(){
  const song=queue[current];
  return song?.profileID===source?song:state.history.find(item=>item.profileID===source)||shownSongs[0];
 }

 function myPins(){
  if(!pins().length)return "";
  return `<section class="station-pins"><h3>${icon("pin")}${t("My Pins")}</h3>
   ${pins().map(({name,target},i)=>`<span><button data-view="${h(target)}" title="${h(name)}">${h(name)}</button><button data-unpin="${i}" aria-label="${h(t("Unpin")+" · "+name)}">${icon("x")}</button></span>`).join("")}</section>`;
 }

 function libraryCounts(list:Song[]){
  const saved=sourceCounts.get(list);
  if(saved)return saved;
  const counts={songs:list.length,albums:uniqueAlbums(list).length,artists:new Set(list.map(s=>s.artist||"")).size};
  sourceCounts.set(list,counts);
  return counts;
 }

 function sidebarNavigation(): string {
  const counts:Record<string,number>=libraryCounts(songs);
  const groups:Record<string,string>={songs:"My music",playlists:"Playlist",radio:"Internet radio",local:"Sources",history:"Activity"};
  const stationSource=state.profiles.some(p=>p.id===source&&p.providerType==="synologyAudioStation");
  const links=["library","favorites","songs","folders","albums","artists","composers","genres","playlists","mix:random","mix:added",...(stationSource?["shared"]:[]),"server-playlists","mixes","radio","user-radio","favorite-radio","podcasts","local","downloads","history","statistics","duplicates"].map(id=>
   id==="shared"?[id,"Shared songs","shared"]:id==="user-radio"?[id,"User-defined radio","added"]:id==="favorite-radio"?[id,"My favorite radio","heart"]:id==="mix:random"?[id,"Random100","shuffle"]:id==="mix:added"?[id,"Recently Added","added"]:nav.find(item=>item[0]===id)!);
  return links.map(([id,label,name])=>{
   const active=!globalSearch()&&(view===id||id==="folders"&&isFolder(view)||id!=="mixes"&&id.endsWith("s")&&view.startsWith(id.slice(0,-1)+":"));
   const heading=groups[id]?`<p class="nav-group">${t(groups[id])}</p>`:"";
   const count=id==="favorites"?state.favorites.length:id==="playlists"?state.playlists.length:counts[id];
   return `${id==="albums"?'<div class="nav-divider"></div>':""}${heading}
    <button class="nav-item ${active?"selected":""}" data-view="${id}" ${active?'aria-current="page"':""}>
     ${panelIcon(name)}<span>${getLanguage()==="en"&&stationTitles[id]||t(label)}</span>${count?`<small>${count}</small>`:""}
    </button>`;
  }).join("");
 }

 function recommendedGenres(){
  const names=serverGenres??defaultGenres;
  if(!names.length)return "";
  return `<div class="section-title"><h2>${t("Recommended Genre")}</h2><button data-view="genres">${t("See all")}${icon("chevron-right")}</button></div>
  <div class="genre-rail"><div class="station-genres">${names.map(name=>`<button data-view="family:${h(encodeURIComponent(name))}" title="${h(name)}">
    <span data-genre-cover="${h(name)}"></span>
    <strong>${h(name)}</strong></button>`).join("")}</div></div>`;
 }

 function familyContent(name:string,artist?:string,album?:string){
  const method=genreMembers.has(name)?"Audio Station":"Audio Station · 6.5.7";
  const tags=[...new Set(shownSongs.map(s=>s.genre?.trim()).filter(Boolean))].sort(collator.compare);
  const info=`<div class="genre-info"><strong>${method}</strong><span>${t("Tracks")} (${shownSongs.length})</span>
   ${tags.length?`<details><summary>${t("Genres")} (${tags.length})</summary><p>${h(tags.join(" · "))}</p></details>`:""}</div>`;
  if(!shownSongs.length)return info+compactEmpty("tags","No matching tracks","");
  if(album!==undefined)return info+libraryControls()+songTable(shownSongs);
  if(artist!==undefined){
   const albums=uniqueAlbums(shownSongs);
   const cards=artworkMode()?`<div class="album-grid">${continuous(albums,song=>albumTile(song,view+":"))}</div>`:albumList(albums,0,undefined,view+":",shownSongs);
   return info+cards;
  }
  const artists=artistCards(shownSongs,false,view+":");
  return info+artists.html;
 }

 function albumTile(song:Song,prefix:string):string { return `<button class="album-card" data-view="${h(prefix+albumID(song))}"><div class="album-cover"><img loading="lazy" src="${h(cover(song))}" data-cover="${h(song.album)}" alt="${h(song.album)}"><span class="cover-play">${icon("play")}</span>${song.codec?`<span class="codec">${h((song.codec||"").toUpperCase())}</span>`:""}</div><strong>${h(song.album||song.title)}</strong><span>${h(song.artist)}</span></button>`; }

 function trackCell(song:Song,key:Field):string {
  const filename=isFolder(view)&&!globalSearch()?directory.names.get(song.id):"";
  if(key==="title")return `<button class="song-info" data-play="${h(song.id)}" title="${h(filename||song.title)}"><img loading="lazy" src="${h(cover(song))}" data-cover="${h(song.album)}" alt=""><span><strong>${h(filename||song.title)}</strong><small>${h(song.artist)}</small></span></button>`;
  if(key==="album"||key==="artist"){
   const id=key==="album"?albumID(song):song.artist;
   return `<button class="album-text" title="${h(song[key])}" data-view="${key}:${h(id)}" data-song-source="${h(song.profileID)}" ${!song[key]||["radio","podcast"].includes(song.profileID)?"disabled":""}>${h(song[key])}</button>`;
  }
  const rating=state.stats[song.id]?.rating||0;
  const value=key==="rating"?"★".repeat(Math.max(0,Math.min(5,rating))):key==="duration"?(song.profileID==="radio"?t("Live"):duration(song.duration)):key==="codec"?song.codec?.toUpperCase():song[key];
  return `<span class="track-value ${key}" title="${h(value||"")}">${h(value||"")}</span>`;
 }

 function stationButton(action:string,glyph:string,label:string,disabled=false,pressed?:boolean){
  const text=h(t(label));
  const graphic=glyph==="loading"?icon("loader-circle"):playerIcon(glyph);
  return `<button type="button" class="station-button ${action==="toggle"?"play-button":""} ${glyph==="loading"?"is-loading":""}" data-action="${action}" title="${text}" aria-label="${text}" ${disabled?"disabled":""} ${pressed===undefined?"":`aria-pressed="${pressed}"`}>${graphic}${action==="repeat"&&repeat==="one"?"<b>1</b>":""}</button>`;
 }

 function stationPlayer(){
  const song=queue[current],position=song?(audio.src?audio.currentTime:resumePosition):0;
  const total=song?(Number.isFinite(audio.duration)?audio.duration:song.duration):0;
  const live=song?.profileID==="radio";
  const muted=audio.muted||audio.volume===0;
  const line=song?[song.album,song.artist].filter(Boolean).join(" - "):"";
  const device=audio as HTMLAudioElement & {webkitShowPlaybackTargetPicker?:()=>void;webkitCurrentPlaybackTargetIsWireless?:boolean};
  const wireless=!!device.webkitCurrentPlaybackTargetIsWireless;
  return (nowPlaying?expandedPlayer():"")+`<footer class="player-bar station-player">
    <input id="progress" type="range" min="0" max="${total||1}" step="0.1" value="${position}" ${!song||live?"disabled":""} aria-label="${h(t("Playback position"))}">
    <div class="station-group" role="group" aria-label="${h(t("Playback"))}">
     ${stationButton("previous","previous","Previous track",!song)}
     ${stationButton("toggle",loadingTrack?"loading":audio.paused?"play":"pause",loadingTrack?"Cancel":audio.paused?"Play":"Pause",!song&&!shownSongs.length)}
     ${stationButton("next","next","Next track",!song)}
     ${stationButton("stop","stop","Stop",!song)}
    </div>
    <div class="now-playing">
     ${song?`<button class="cover-expand" data-action="now-playing" title="${t("Now playing")}" aria-label="${t("Now playing")}"><img class="now-cover" src="${h(cover(song))}" data-cover="${h(song.album)}" alt=""></button>`:`<div class="now-placeholder">${stationGlyph("music-2")}</div>`}
     <div class="now-playing-copy" ${song?"":"hidden"}>
      <strong title="${h(song?.title)}">${h(song?.title)}</strong>
      <span title="${h(line)}">${h(line)}</span>
      <div><time id="position">${duration(position)}</time> / <time id="duration">${live?t("Live"):duration(total)}</time></div>
     </div>
    </div>
    <div class="station-group">
     ${stationButton("queue","queue","Playing Queue",false,panel==="queue")}
     ${stationButton("lyrics","lyrics","Lyrics",!song,panel==="lyrics")}
    </div>
    <div class="station-group">
     <div class="station-volume">
      ${stationButton("mute",muted?"muted":"volume",muted?"Unmute":"Mute",false,muted)}
      <div class="station-popup"><input id="volume" type="range" min="0" max="1" step="0.01" value="${muted?0:audio.volume}" style="--volume:${muted?0:audio.volume*100}%" aria-label="${t("Volume")}" aria-orientation="vertical"></div>
     </div>
     ${stationButton("repeat","repeat",repeat==="one"?"Repeat one":repeat==="all"?"Repeat all":"Repeat off",false,repeat!=="off")}
     ${stationButton("shuffle","shuffle","Shuffle",false,shuffle)}
    </div>
    <div class="station-group">
     <details class="station-output">
      <summary class="station-button" title="${t("Audio output")}" aria-label="${t("Audio output")}">${playerIcon("output")}</summary>
      <div class="station-popup">
       <button data-action="${wireless?"airplay":"close-output"}">${icon(wireless?"monitor":"check")}${t("My computer")}</button>
       ${device.webkitShowPlaybackTargetPicker?`<button data-action="airplay">${icon(wireless?"check":"airplay")}AirPlay</button>`:""}
       <button data-action="audio-settings">${icon("sliders-horizontal")}${t("Audio settings")}</button>
      </div>
     </details>
    </div>
  </footer>`;
 }

 function html(){
  const windowTools=`${tool("mini-player","picture-in-picture-2","Mini player")}${tool("refresh","refresh-cw","Refresh")}`;
  const connection=connectionMenu(state.profiles,source,icon,h);
  const account=!miniMode&&!expanded?accountStrip(state.profiles.find(p=>p.id===source),icon,h,connection,windowTools):"";
  const body=content();
  return `${account}<div class="mini-heading"><span>${t(queue[current]?"Now playing":"Ready to listen")}</span><div>${tool("pin-mini","pin","Always on top",miniPinned)}${tool("mini-player","expand","Full player")}</div></div><aside id="station-sidebar" class="sidebar">${searchBox()}<p class="nav-label">${t("Library")}</p><nav>${sidebarNavigation()}</nav><button class="add-playlist" data-action="new-playlist">${icon("plus")} ${t("Create playlist")}</button><div class="sidebar-bottom"><span>${songs.length} ${t("Tracks")}</span></div></aside><div class="workspace"><header class="toolbar"><div class="navigation-controls"><button class="icon-button" data-action="back" ${backStack.length?"":"disabled"} title="${h(t("Back"))}" aria-label="${h(t("Back"))}">${icon("chevron-left")}</button><button class="icon-button" data-action="forward" ${forwardStack.length?"":"disabled"} title="${h(t("Forward"))}" aria-label="${h(t("Forward"))}">${icon("chevron-right")}</button></div><div class="breadcrumbs"><strong>${h(globalSearch()?t("Search results"):title())}</strong></div>${layoutPicker()}</header><div class="content-split"><main class="content">${body}</main>${panel?sidePanel():""}</div></div>${miniMode?player():stationPlayer()}<div id="modal-root"></div>`;
 }

 const collection=!globalSearch()&&!!collectionKeys[view];
 const folders=!globalSearch()&&isFolder(view);
 const playlistIndex=!globalSearch()&&view==="playlists";
 const radioView=!globalSearch()&&["radio","user-radio","favorite-radio"].includes(view);
 const inQueue=stationQueue();
 function actionOptions(){
  const targets=collection||folders?selectedPins():[];
  const pinEnabled=targets.some(pin=>!pins().some(p=>p.target===pin.target));
  return {items:actionTracks(),total:shownSongs.length,playlists:state.playlists,
    radio:radioView&&!inQueue?view:"",favorites:state.favorites,playlistsPage:!inQueue&&playlistIndex,folder:!inQueue&&folders,pinEnabled,
    rating:songRating,escape:h,collection:!inQueue&&collection,queueIndex:inQueue?queueSelection:undefined,queueSize:inQueue?queue.length:0};
 }
 function mount(app:HTMLElement){
  app.dataset.layout=layoutKey()?(artworkMode()?"artwork":"list"):"";
  app.innerHTML=html();
  if(folders&&view==="folders")app.querySelector(".folder-path")?.remove();
  if(inQueue){
   const heading=app.querySelector<HTMLElement>(".breadcrumbs strong")!;
   heading.textContent=t("Playing Queue");
   const cover=queue[current];
   const image=document.createElement("img");
   image.className="queue-art";
   image.alt=cover?.album||"";
   image.src=cover?mediaURL(cover.artwork||artwork(cover.album||cover.title)):appIcon;
   app.querySelector(".detail-panel")!.prepend(image);
   app.querySelector(".queue-summary .actions")?.remove();
   app.querySelector(".content")!.setAttribute("inert","");
  }
  if(inQueue||(!busy&&!error&&(ratings.size||libraryDashboard()||familyRoute(view)||collection||folders||playlistIndex||radioView||app.querySelector(".content .song-table")))){
   const tools=musicActions(actionOptions());
   app.querySelector(".toolbar .breadcrumbs")!.insertAdjacentHTML("afterend",tools);
   if(playlistIndex)app.querySelector(".content > .page-heading")?.remove();
   app.querySelectorAll('.content :is([data-action="play-all"],[data-action="shuffle-all"],[data-action="add-selected"],[data-action="queue-selected"],[data-action="download-selected"])').forEach(button=>button.remove());
   app.querySelectorAll(".content .actions:empty").forEach(group=>group.remove());
  }
  const controls=app.querySelector(".content > .page-heading:has(h1 small) + .library-controls");
  const actions=controls?.previousElementSibling?.querySelector(".actions");
  if(actions&&controls&&!view.startsWith("playlist:"))controls.prepend(actions);
  app.querySelectorAll(".library-controls:has(+ .track-list)").forEach(bar=>{
   if(!bar.querySelector(".actions,.smart-badge"))bar.remove();
  });
 }
 return {mount,actionMenu:()=>musicActionMenu(actionOptions())};
}
