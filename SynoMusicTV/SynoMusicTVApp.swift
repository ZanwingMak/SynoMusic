import SwiftUI

/// Apple TV 的界面与播放状态各自持久存在，切换栏目不会重建音频引擎。
@main
struct SynoMusicTVApp: App {
    @StateObject private var library = TVLibraryStore()
    @StateObject private var playback = TVPlayback()
    @StateObject private var servers = ServerStore()
    @StateObject private var playlists = PlaylistStore()
    @StateObject private var language = LanguageManager.shared

    var body: some Scene {
        WindowGroup {
            TVRootView()
                .environmentObject(library).environmentObject(playback)
                .environmentObject(servers).environmentObject(playlists).environmentObject(language)
                .environment(\.locale, Locale(identifier: language.current.lookupCode))
                .preferredColorScheme(.dark).tint(TVStyle.accent)
                .buttonStyle(TVControlStyle())
        }
    }
}

extension String {
    /// 电视复用已有七种语言，不维护另一套用户语言设置。
    @MainActor var t: String { LanguageManager.shared.t(self) }
}

/// 大屏以中性深色衬托真实专辑封面，强调色仅用于播放和选中状态。
enum TVStyle {
    static let accent = Color(red: 0.88, green: 0.69, blue: 0.49)
    static let background = Color(red: 0.055, green: 0.063, blue: 0.075)
    static let surface = Color.white.opacity(0.055)
    static let secondaryText = Color.white.opacity(0.72)
    static let margin: CGFloat = 72
}

/// 路由保留媒体标识，返回交给系统导航和焦点恢复。
enum TVRoute: Hashable {
    case album(Album), artists, artist(Artist), songs, favorites, history, mixes, mix(String)
    case playlists, playlist(UUID), serverPlaylists, remotePlaylist(Playlist)
    case genres, genre(String), folders, folder(String), nasFolder(FolderNode), radio, podcasts, episodes(PodcastShow)
}

/// 每个栏目拥有独立导航栈，避免从搜索跳到设置后混入其他栏目的返回历史。
private struct TVTabRoot<Content: View>: View {
    @EnvironmentObject private var library: TVLibraryStore
    @State private var path: [TVRoute] = []
    @ViewBuilder let content: () -> Content

    var body: some View {
        NavigationStack(path: $path) {
            content().navigationDestination(for: TVRoute.self) { TVDestination(route: $0) }
        }
        .onReceive(library.$client) { _ in path = [] }
        .onChange(of: library.isDemo) { _, _ in path = [] }
    }
}

/// 原生顶栏负责栏目切换，播放器浮层与当前栏目的返回路径互不干扰。
struct TVRootView: View {
    @EnvironmentObject private var library: TVLibraryStore
    @EnvironmentObject private var playback: TVPlayback
    @EnvironmentObject private var servers: ServerStore
    @EnvironmentObject private var playlists: PlaylistStore
    @EnvironmentObject private var language: LanguageManager
    @State private var showPlayer = false

    var body: some View {
        TabView {
            TVTabRoot { TVHomeView(openPlayer: { showPlayer = true }) }
                .tabItem { Label("首页".t, systemImage: "house") }
            TVTabRoot { TVBrowseView() }
                .tabItem { Label("资料库".t, systemImage: "square.stack") }
            TVTabRoot { TVCollectionView() }
                .tabItem { Label("我的音乐".t, systemImage: "heart") }
            TVTabRoot { TVSearchView() }
                .tabItem { Label("搜索".t, systemImage: "magnifyingglass") }
            TVTabRoot { TVSettingsView() }
                .tabItem { Label("设置".t, systemImage: "gearshape") }
        }
        .id(language.current.rawValue)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if playback.song != nil {
                TVPlaybackDock { showPlayer = true }
                    .padding(.horizontal, TVStyle.margin).padding(.bottom, 20)
            }
        }
        .background(TVStyle.background.ignoresSafeArea())
        .fullScreenCover(isPresented: $showPlayer) { TVNowPlayingView { showPlayer = false }.tvControls().onPlayPauseCommand { playback.toggle() } }
        .onPlayPauseCommand { playback.toggle() }
        .onChange(of: playback.song?.id) { previous, current in
            if current == nil { showPlayer = false }
            else if previous == nil { showPlayer = true }
        }
        .onReceive(library.$client) { client in playback.setSource(client, demo: client == nil && library.isDemo) }
        .onChange(of: library.isDemo) { _, demo in playback.setSource(library.client, demo: demo) }
        .task {
            guard library.client == nil && !library.isDemo else { return }
            #if DEBUG
            let args = ProcessInfo.processInfo.arguments
            if args.contains("-demo") {
                library.useDemo(playlists: playlists)
                playback.setSource(nil, demo: true)
                if args.contains("-player") { playback.play(library.songs); showPlayer = true }
                return
            }
            #endif
            if let profile = servers.defaultProfile, servers.password(for: profile) != nil {
                await library.connect(profile, password: "", servers: servers, playlists: playlists)
            }
        }
    }
}

/// 内容卡片的焦点保留文字对比，并给缩放预留独立的视觉边界。
struct TVCardStyle: ButtonStyle {
    @Environment(\.isFocused) private var focused
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// 焦点以轮廓、亮度和轻微缩放共同表达；减少动态效果时保持静止。
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .padding(18)
            .background(focused ? Color.white.opacity(0.14) : TVStyle.surface, in: RoundedRectangle(cornerRadius: 16))
            .overlay { RoundedRectangle(cornerRadius: 16).stroke(focused ? Color.white.opacity(0.85) : .white.opacity(0.04), lineWidth: focused ? 3 : 1) }
            .scaleEffect(reduceMotion ? 1 : configuration.isPressed ? 0.98 : focused ? 1.035 : 1)
            .shadow(color: .black.opacity(focused ? 0.3 : 0), radius: 18, y: 8)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: focused)
    }
}

/// 常规动作采用清晰的圆角矩形，避免一屏胶囊按钮争夺注意力。
struct TVControlStyle: ButtonStyle {
    @Environment(\.isFocused) private var focused
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// 聚焦时使用亮底深字，未聚焦时使用轻材质与稳定文字。
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .tvText(.title)
            .foregroundStyle(focused ? TVStyle.background : .white)
            .padding(.horizontal, 24).padding(.vertical, 15)
            .background(focused ? Color.white : .white.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
            .scaleEffect(reduceMotion ? 1 : configuration.isPressed ? 0.97 : focused ? 1.04 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.16), value: focused)
    }
}

/// 歌曲行只在聚焦时显示底色，避免把整张曲目表做成厚重卡片墙。
struct TVSongRowStyle: ButtonStyle {
    @Environment(\.isFocused) private var focused

    /// 行焦点不改变文字颜色，当前歌曲标记仍可独立识别。
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.padding(.horizontal, 18).padding(.vertical, 12)
            .background(focused ? .white.opacity(0.15) : .clear, in: RoundedRectangle(cornerRadius: 12))
            .overlay { RoundedRectangle(cornerRadius: 12).stroke(focused ? .white.opacity(0.7) : .clear, lineWidth: 2) }
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

/// 真实封面加载失败时保留比例，演示封面只出现在用户明确选择的演示资料库中。
struct TVArtwork: View {
    @EnvironmentObject private var library: TVLibraryStore
    var url: URL?
    let title: String

    var body: some View {
        Group {
            if library.isDemo { DemoArtworkView(title: title, seed: title) }
            else {
                AsyncImage(url: url) { image in image.resizable().scaledToFill() } placeholder: {
                    ZStack {
                        LinearGradient(colors: [.gray.opacity(0.25), .gray.opacity(0.08)], startPoint: .topLeading, endPoint: .bottomTrailing)
                        Image(systemName: "music.note").font(.system(size: 42)).foregroundStyle(.white.opacity(0.35))
                    }
                }
            }
        }.aspectRatio(1, contentMode: .fit).clipShape(RoundedRectangle(cornerRadius: 12))
    }
}

/// 页面标题采用统一的阅读层级，资料来源只在需要时出现。
struct TVHeading: View {
    let title: String
    var subtitle = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).tvText(.page).lineLimit(2).fixedSize(horizontal: false, vertical: true)
            if !subtitle.isEmpty { Text(subtitle).tvText(.secondary).foregroundStyle(TVStyle.secondaryText).lineLimit(2) }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(.top, 24).padding(.bottom, 4)
    }
}

/// 连接、加载和失败状态提供具体原因与恢复入口。
struct TVEmptyState: View {
    let title: String
    let message: String
    var symbol = "music.note"
    var retry: (() -> Void)?

    var body: some View {
        VStack(spacing: 22) {
            Image(systemName: symbol).font(.system(size: 54, weight: .light)).foregroundStyle(TVStyle.accent)
            VStack(spacing: 12) {
                Text(title).tvText(.section)
                Text(message).tvText(.body).foregroundStyle(TVStyle.secondaryText)
                    .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).frame(maxWidth: 700)
            }
            if let retry { Button("重试".t, action: retry) }
        }.frame(maxWidth: .infinity, minHeight: 300).padding(36)
    }
}

/// 紧凑播放条让曲库内容保持可见，展开与播放按钮拥有各自的焦点。
private struct TVPlaybackDock: View {
    @EnvironmentObject private var playback: TVPlayback
    @EnvironmentObject private var library: TVLibraryStore
    let onExpand: () -> Void

    var body: some View {
        HStack(spacing: 18) {
            Button(action: onExpand) {
                HStack(spacing: 18) {
                    TVArtwork(url: playback.song.flatMap { library.client?.songCoverURL(song: $0) }, title: playback.song?.album ?? "").frame(width: 52, height: 52)
                    VStack(alignment: .leading, spacing: 5) {
                        Text(playback.song?.title ?? "").tvText(.title).lineLimit(1)
                        Text(playback.song?.artist ?? "").tvText(.caption).foregroundStyle(TVStyle.secondaryText).lineLimit(1)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: "arrow.up.left.and.arrow.down.right").font(.system(size: 20))
                }.foregroundStyle(.white)
            }.buttonStyle(TVSongRowStyle()).accessibilityLabel("正在播放".t)
            Button(action: playback.toggle) { Image(systemName: playback.isPlaying ? "pause.fill" : "play.fill").frame(width: 28, height: 28) }
                .accessibilityLabel((playback.isPlaying ? "暂停" : "播放").t)
            Button { playback.advance() } label: { Image(systemName: "forward.fill").frame(width: 28, height: 28) }.accessibilityLabel("下一首".t)
        }.padding(8).background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 20))
    }
}

extension View {
    /// 模态页与主界面共享深色外观和遥控器按钮规则。
    func tvControls() -> some View {
        buttonStyle(TVControlStyle()).tint(TVStyle.accent).preferredColorScheme(.dark)
    }
}
