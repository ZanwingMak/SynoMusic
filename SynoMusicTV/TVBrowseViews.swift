import SwiftUI

/// 首页先提供继续聆听与常用入口，再以横向专辑轨道展示收藏。
struct TVHomeView: View {
    @EnvironmentObject private var library: TVLibraryStore
    @EnvironmentObject private var playback: TVPlayback
    @EnvironmentObject private var playlists: PlaylistStore
    @State private var showConnection = false
    @State private var startingAlbum = false
    let openPlayer: () -> Void

    private var featured: Album? {
        if let current = playback.song ?? playback.history.first,
           let album = library.albums.first(where: { $0.name == current.album && ($0.artist == current.albumArtist || $0.displayArtist == current.artist) }) { return album }
        return library.recentAlbums.first ?? library.albums.first
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 32) {
                if library.client != nil || library.isDemo {
                    hero
                    HStack(spacing: 24) {
                        TVNavigationCard(title: "我喜欢的".t, subtitle: TVTextRole.quantity(playlists.favoritesPlaylist.songCount, unit: "首歌".t), symbol: "heart", route: .favorites)
                        TVNavigationCard(title: "我的歌单".t, subtitle: "我的音乐".t, symbol: "music.note.list", route: .playlists)
                        TVNavigationCard(title: "随机探索".t, subtitle: "智能歌单".t, symbol: "shuffle", route: .mix("random"))
                    }.focusSection()
                    if !playback.history.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                        Text("最近播放".t).tvText(.section)
                        ScrollView(.horizontal) {
                            LazyHStack(spacing: 24) {
                                ForEach(Array(playback.history.prefix(10))) { song in
                                    Button { playback.play(playback.history, at: playback.history.firstIndex(where: { $0.id == song.id }) ?? 0) } label: {
                                        HStack(spacing: 18) {
                                            TVArtwork(url: library.client?.songCoverURL(song: song), title: song.album ?? song.title).frame(width: 76, height: 76)
                                            VStack(alignment: .leading, spacing: 8) {
                                                Text(song.title).tvText(.title).lineLimit(1)
                                                Text(song.artist ?? "").tvText(.secondary).foregroundStyle(TVStyle.secondaryText).lineLimit(1)
                                            }.frame(width: 240, alignment: .leading)
                                        }.foregroundStyle(.white)
                                    }.buttonStyle(TVCardStyle())
                                }
                            }.padding(.vertical, 16)
                        }.scrollClipDisabled().focusSection()
                        }.padding(.top, 12)
                    }
                    if !library.recentAlbums.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                        Text("最近添加".t).tvText(.section)
                        ScrollView(.horizontal) {
                            LazyHStack(spacing: 28) { ForEach(library.recentAlbums) { TVAlbumCard(album: $0).frame(width: 238) } }.padding(.vertical, 16)
                        }.scrollClipDisabled().focusSection()
                        }.padding(.top, 12)
                    }
                } else {
                    welcome
                }
                if library.isLoading { ProgressView("正在加载".t).padding(.vertical, 12) }
                if let error = library.error {
                    HStack(spacing: 20) {
                        Label(error, systemImage: "wifi.exclamationmark").tvText(.secondary).foregroundStyle(TVStyle.secondaryText)
                        Spacer()
                        Button("重试".t) { Task { await library.refresh() } }
                    }
                }
            }.padding(.horizontal, TVStyle.margin).padding(.top, 24).padding(.bottom, 40)
        }.scrollClipDisabled()
        .sheet(isPresented: $showConnection) { TVServerEditor().tvControls() }
    }

    private var hero: some View {
        HStack(spacing: 64) {
            VStack(alignment: .leading, spacing: 20) {
                Label(library.isDemo ? "演示资料库".t : library.client?.profile.name ?? "资料库".t, systemImage: "music.note.house")
                    .tvText(.caption).foregroundStyle(TVStyle.accent)
                VStack(alignment: .leading, spacing: 10) {
                    Text(playback.song?.title ?? featured?.name ?? "你的音乐，你的空间。".t)
                        .tvText(.display).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                    Text(playback.song?.artist ?? featured?.displayArtist ?? "浏览自己的音乐收藏，选择歌曲开始聆听。".t)
                        .tvText(.body).foregroundStyle(TVStyle.secondaryText).lineLimit(2)
                }
                HStack(spacing: 22) {
                    if playback.song != nil {
                        Button { playback.resume(); openPlayer() } label: { Label("继续聆听".t, systemImage: "play.fill") }
                    } else if featured != nil {
                        Button { Task { await playFeatured() } } label: {
                            Label(startingAlbum ? "正在加载".t : "播放专辑".t, systemImage: "play.fill")
                        }.disabled(startingAlbum)
                    }
                    Button { playback.play(library.songs, shuffled: true) } label: { Label("随机播放".t, systemImage: "shuffle") }
                        .disabled(library.songs.isEmpty)
                }.padding(.top, 8)
            }.frame(maxWidth: .infinity, alignment: .leading)
            if playback.song != nil || featured != nil {
                heroArtwork
                    .frame(width: 270, height: 270).shadow(color: .black.opacity(0.35), radius: 30, y: 18)
            }
        }
        .padding(40).frame(minHeight: 350)
        .background {
            ZStack {
                TVStyle.surface
                heroArtwork.blur(radius: 65).opacity(0.22)
                LinearGradient(colors: [TVStyle.background.opacity(0.9), TVStyle.background.opacity(0.2)], startPoint: .leading, endPoint: .trailing)
            }.clipShape(RoundedRectangle(cornerRadius: 24))
        }.focusSection()
    }

    private var heroArtwork: some View {
        Group {
            if let song = playback.song { TVArtwork(url: library.client?.songCoverURL(song: song), title: song.album ?? song.title) }
            else if let album = featured { TVArtwork(url: library.client?.albumCoverURL(album: album), title: album.name) }
        }
    }

    private var welcome: some View {
        HStack(spacing: 64) {
            VStack(alignment: .leading, spacing: 28) {
                Text("SYNO / MUSIC").tvText(.caption).tracking(4).foregroundStyle(TVStyle.accent)
                TVHeading(title: "你的音乐，你的空间。".t, subtitle: "连接自己的音乐服务器".t)
                HStack(spacing: 24) {
                    Button("添加服务器".t) { showConnection = true }
                    Button("体验演示资料库".t) { library.useDemo(playlists: playlists) }
                }
                Text("Synology · Plex · Jellyfin · Emby · WebDAV · SMB").tvText(.caption).foregroundStyle(TVStyle.secondaryText)
            }.frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "hifispeaker.2").font(.system(size: 150, weight: .ultraLight)).foregroundStyle(TVStyle.accent.opacity(0.8))
        }.padding(48).frame(minHeight: 480).background(TVStyle.surface, in: RoundedRectangle(cornerRadius: 24))
    }

    /// 播放封面对应的真实专辑，失败时留在当前页面并展示错误。
    private func playFeatured() async {
        guard let album = featured else { return }
        startingAlbum = true
        defer { startingAlbum = false }
        do { playback.play(try await library.albumSongs(album)) }
        catch { library.error = error.localizedDescription }
    }
}

/// 专辑卡片保留服务端专辑标识，点击读取该发行的真实曲目。
struct TVAlbumCard: View {
    @EnvironmentObject private var library: TVLibraryStore
    let album: Album
    var body: some View {
        NavigationLink(value: TVRoute.album(album)) {
            VStack(alignment: .leading, spacing: 18) {
                TVArtwork(url: library.client?.albumCoverURL(album: album), title: album.name)
                VStack(alignment: .leading, spacing: 8) {
                    Text(album.name).tvText(.title).lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(album.displayArtist).tvText(.secondary).foregroundStyle(TVStyle.secondaryText).lineLimit(1)
                }.frame(maxWidth: .infinity, minHeight: 100, alignment: .topLeading)
            }.foregroundStyle(.white)
        }.buttonStyle(TVCardStyle())
    }
}

/// 入口卡片在文字、图形和焦点样式上都能辨识，长译文允许换行。
struct TVNavigationCard: View {
    let title: String
    var subtitle = ""
    let symbol: String
    let route: TVRoute
    var body: some View {
        NavigationLink(value: route) {
            VStack(alignment: .leading, spacing: 20) {
                Image(systemName: symbol).font(.system(size: 36, weight: .light)).foregroundStyle(TVStyle.accent)
                VStack(alignment: .leading, spacing: 8) {
                    Text(title).tvText(.title).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                    if !subtitle.isEmpty { Text(subtitle).tvText(.secondary).foregroundStyle(TVStyle.secondaryText).lineLimit(2) }
                }
            }.frame(maxWidth: .infinity, minHeight: 102, alignment: .leading).padding(8).foregroundStyle(.white)
        }.buttonStyle(TVCardStyle())
    }
}

/// 电视资料库提供专辑墙和明确的类型入口，完整分页结果由共享资料库状态提供。
struct TVBrowseView: View {
    @EnvironmentObject private var library: TVLibraryStore
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                TVHeading(title: "资料库".t, subtitle: library.client?.profile.name ?? (library.isDemo ? "演示资料库".t : "未连接服务器".t))
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 26), count: 4), spacing: 26) {
                    TVNavigationCard(title: "所有歌曲".t, symbol: "music.note", route: .songs)
                    TVNavigationCard(title: "艺术家".t, symbol: "music.mic", route: .artists)
                    TVNavigationCard(title: "服务器歌单".t, symbol: "server.rack", route: .serverPlaylists)
                    TVNavigationCard(title: "流派".t, symbol: "guitars", route: .genres)
                    TVNavigationCard(title: "文件夹".t, symbol: "folder", route: .folders)
                    TVNavigationCard(title: "电台".t, symbol: "antenna.radiowaves.left.and.right", route: .radio)
                    TVNavigationCard(title: "播客".t, symbol: "mic", route: .podcasts)
                    TVNavigationCard(title: "智能歌单".t, symbol: "sparkles", route: .mixes)
                }.focusSection()
                Text("全部专辑".t).tvText(.section).padding(.top, 18)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 250, maximum: 350), spacing: 28)], spacing: 28) { ForEach(library.albums) { TVAlbumCard(album: $0) } }
                if library.albums.isEmpty { TVEmptyState(title: library.isLoading ? "正在加载".t : "无歌曲".t, message: "连接自己的音乐服务器".t) }
            }.padding(.horizontal, 64).padding(.bottom, 40)
        }.scrollClipDisabled()
    }
}

/// 搜索提交和清除分别处理，输入法组词时不会发送请求或抢夺焦点。
struct TVSearchView: View {
    @EnvironmentObject private var library: TVLibraryStore
    @State private var keyword = ""
    @State private var results: [Song] = []
    @State private var busy = false
    @State private var searched = false
    @State private var error: String?
    @State private var generation = UUID()
    @State private var submittedQuery = ""

    private var albumResults: [Album] {
        guard !submittedQuery.isEmpty else { return [] }
        return library.albums.filter { $0.name.localizedCaseInsensitiveContains(submittedQuery) || $0.displayArtist.localizedCaseInsensitiveContains(submittedQuery) }
    }

    private var artistResults: [Artist] {
        guard !submittedQuery.isEmpty else { return [] }
        return library.artists.filter { $0.name.localizedCaseInsensitiveContains(submittedQuery) }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                TVHeading(title: "搜索".t, subtitle: "搜索音乐库".t)
                HStack(spacing: 24) {
                    TextField("搜索歌曲、艺术家、专辑".t, text: $keyword).onSubmit { Task { await search() } }
                    Button("搜索".t) { Task { await search() } }.disabled(keyword.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || busy)
                    if !keyword.isEmpty { Button("清除".t, action: clear) }
                }
                if busy { ProgressView("正在加载".t) }
                if let error { TVEmptyState(title: "加载失败".t, message: error, retry: { Task { await search() } }) }
                if !albumResults.isEmpty {
                    Text("专辑".t).tvText(.section)
                    ScrollView(.horizontal) {
                        LazyHStack(spacing: 28) { ForEach(albumResults) { TVAlbumCard(album: $0).frame(width: 238) } }.padding(16)
                    }.scrollClipDisabled().focusSection()
                }
                if !artistResults.isEmpty {
                    Text("艺术家".t).tvText(.section)
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 24), count: 3), spacing: 24) {
                        ForEach(artistResults) { artist in TVNavigationCard(title: artist.name, symbol: "music.mic", route: .artist(artist)) }
                    }.focusSection()
                }
                if !results.isEmpty {
                    Text("歌曲".t).tvText(.section)
                    TVSongList(songs: results)
                } else if !busy && error == nil && albumResults.isEmpty && artistResults.isEmpty {
                    TVEmptyState(title: (searched ? "没有找到结果" : "搜索音乐库").t, message: "输入关键词，查找你的音乐。".t, symbol: "magnifyingglass")
                }
            }.padding(.horizontal, 64).padding(.bottom, 40)
        }
        .onReceive(library.$client) { _ in clear() }
        .onChange(of: library.isDemo) { _, _ in clear() }
    }

    /// 清空输入、结果和请求代次，切换音乐源时不残留上一个账号的搜索。
    private func clear() { generation = UUID(); keyword = ""; submittedQuery = ""; results = []; error = nil; busy = false; searched = false }

    /// 保留搜索代次，前一次请求不会覆盖后来输入的查询结果。
    private func search() async {
        let query = keyword.trimmingCharacters(in: .whitespacesAndNewlines); guard !query.isEmpty else { return }
        let request = UUID(); generation = request; busy = true; error = nil; searched = true; results = []; submittedQuery = query
        do {
            let found: [Song]
            if let client = library.client { found = try await client.searchSongs(keyword: query, limit: 500, offset: 0) }
            else { found = library.songs.filter { [$0.title, $0.artist ?? "", $0.album ?? ""].contains { $0.localizedCaseInsensitiveContains(query) } } }
            guard request == generation else { return }; results = found
        } catch { if request == generation { self.error = error.localizedDescription } }
        if request == generation { busy = false }
    }
}

/// 每首歌曲有独立播放入口和长按菜单，焦点高亮不会改变正在播放的歌曲。
struct TVSongList: View {
    @EnvironmentObject private var playback: TVPlayback
    @EnvironmentObject private var library: TVLibraryStore
    @EnvironmentObject private var playlists: PlaylistStore
    let songs: [Song]
    var playlistID: UUID? = nil
    @State private var addingSong: Song?
    @State private var infoSong: Song?
    var body: some View {
        LazyVStack(spacing: 12) {
            ForEach(Array(songs.enumerated()), id: \.offset) { index, song in
                Button { playback.play(songs, at: index) } label: {
                    HStack(spacing: 22) {
                        Text("\(index + 1)").tvText(.caption).monospacedDigit().foregroundStyle(TVStyle.secondaryText).frame(width: 42)
                        TVArtwork(url: library.client?.songCoverURL(song: song), title: song.album ?? song.title).frame(width: 58, height: 58)
                        VStack(alignment: .leading, spacing: 6) {
                            Text(song.title).tvText(.title).lineLimit(2)
                            Text(song.artist ?? "").tvText(.secondary).foregroundStyle(TVStyle.secondaryText).lineLimit(1)
                        }.frame(maxWidth: .infinity, alignment: .leading)
                        Text(song.album ?? "").tvText(.secondary).foregroundStyle(TVStyle.secondaryText).lineLimit(1).frame(maxWidth: 360, alignment: .leading)
                        if playlists.isFavorite(song.id) { Image(systemName: "heart.fill").foregroundStyle(TVStyle.accent) }
                        if playback.song?.id == song.id { Image(systemName: "waveform").foregroundStyle(TVStyle.accent) }
                        Text(song.id.hasPrefix("radio:") ? "直播".t : Self.time(song.duration)).tvText(.caption).monospacedDigit().frame(width: 82, alignment: .trailing)
                    }.foregroundStyle(.white)
                }
                .buttonStyle(TVSongRowStyle())
                .contextMenu {
                    Button(playlists.isFavorite(song.id) ? "取消喜欢".t : "喜欢".t) { playlists.toggleFavorite(song) }
                    Button("接下来播放".t) { playback.enqueue(song, next: true) }
                    Button("加入队列".t) { playback.enqueue(song) }
                    Button("添加到歌单…".t) { addingSong = song }
                    Button("歌曲信息".t) { infoSong = song }
                    if let playlistID { Button("从歌单移除".t) { playlists.remove(song.id, from: playlistID) } }
                }
                .accessibilityHint("长按查看歌曲操作".t)
            }
        }
        .sheet(item: $addingSong) { TVAddToPlaylistView(song: $0).tvControls() }
        .sheet(item: $infoSong) { TVSongInfoView(song: $0).tvControls() }
    }

    /// 远距离阅读使用稳定的分钟秒格式，未知长度不伪造播放时长。
    static func time(_ value: Double) -> String { guard value.isFinite, value >= 0 else { return "–:––" }; return String(format: "%d:%02d", Int(value) / 60, Int(value) % 60) }
}
