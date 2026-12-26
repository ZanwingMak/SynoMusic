import SwiftUI
import UIKit

/// 播放页让封面与歌词成为主角，主要传输操作保持在一行内。
struct TVNowPlayingView: View {
    @EnvironmentObject private var playback: TVPlayback
    @EnvironmentObject private var library: TVLibraryStore
    @EnvironmentObject private var playlists: PlaylistStore
    @State private var pane = "lyrics"
    @State private var showInfo = false
    @State private var showAdd = false
    @FocusState private var playFocused: Bool
    let onClose: () -> Void

    var body: some View {
        GeometryReader { geometry in
            VStack(spacing: 28) {
                HStack {
                    Button(action: onClose) { Label("返回".t, systemImage: "chevron.down") }
                    Spacer()
                    VStack(spacing: 5) {
                        Text("正在播放".t).tvText(.secondary)
                        Text(library.isDemo ? "演示资料库".t : library.client?.profile.name ?? "SynoMusic")
                            .tvText(.caption).foregroundStyle(TVStyle.secondaryText)
                    }
                    Spacer()
                    Menu {
                        Button("添加到歌单…".t) { showAdd = true }
                        Button("歌曲信息".t) { showInfo = true }
                        Menu("睡眠定时".t) {
                            Button("关闭".t) { playback.sleep(after: 0) }
                            ForEach([15, 30, 60, 90], id: \.self) { minutes in
                                Button(TVTextRole.quantity(minutes, unit: "分钟".t)) { playback.sleep(after: minutes) }
                            }
                        }
                    } label: { Label("更多操作".t, systemImage: "ellipsis") }
                }
                HStack(spacing: 72) {
                    VStack(spacing: 20) {
                        if let song = playback.song {
                            TVArtwork(url: library.client?.songCoverURL(song: song), title: song.album ?? song.title)
                                .frame(width: artworkSize(geometry.size), height: artworkSize(geometry.size))
                                .shadow(color: .black.opacity(0.35), radius: 40, y: 20)
                            VStack(spacing: 8) {
                                Text(song.title).tvText(.page).lineLimit(2).multilineTextAlignment(.center)
                                    .fixedSize(horizontal: false, vertical: true)
                                Text(song.artist ?? "").tvText(.body).foregroundStyle(TVStyle.secondaryText).lineLimit(1)
                            }.frame(minHeight: 96)
                        }
                        TVPlaybackTimeline()
                        HStack(spacing: 30) {
                            Button(action: playback.previous) { Image(systemName: "backward.fill") }
                                .buttonStyle(TVTransportStyle()).accessibilityLabel("上一首".t)
                            Button(action: playback.toggle) {
                                Group {
                                    if playback.isBuffering { ProgressView().tint(.black) }
                                    else { Image(systemName: playback.isPlaying ? "pause.fill" : "play.fill") }
                                }
                            }.buttonStyle(TVTransportStyle(primary: true)).focused($playFocused)
                                .accessibilityLabel((playback.isPlaying ? "暂停" : "播放").t)
                            Button { playback.advance() } label: { Image(systemName: "forward.fill") }
                                .buttonStyle(TVTransportStyle()).accessibilityLabel("下一首".t)
                        }.focusSection()
                        HStack(spacing: 20) {
                            accessory("shuffle", title: "随机", selected: playback.shuffle) { playback.shuffle.toggle() }
                            accessory(playlists.isFavorite(playback.song?.id ?? "") ? "heart.fill" : "heart", title: "喜欢", selected: playlists.isFavorite(playback.song?.id ?? "")) {
                                if let song = playback.song { playlists.toggleFavorite(song) }
                            }
                            accessory(playback.repeatMode == .one ? "repeat.1" : "repeat", title: "循环", selected: playback.repeatMode != .off) {
                                playback.repeatMode = playback.repeatMode == .off ? .all : playback.repeatMode == .all ? .one : .off
                            }
                        }.focusSection()
                    }.frame(width: min(620, geometry.size.width * 0.43))
                    VStack(alignment: .leading, spacing: 24) {
                        Picker("正在播放".t, selection: $pane) {
                            Text("歌词".t).tag("lyrics")
                            Text("队列".t).tag("queue")
                        }.pickerStyle(.segmented)
                        if let error = playback.error {
                            TVEmptyState(title: "无法播放".t, message: error, symbol: "exclamationmark.triangle", retry: playback.resume)
                        } else if pane == "lyrics" { TVLyricsView(onFollow: { playFocused = true }) }
                        else { queue }
                        HStack {
                            Text(playback.song?.album ?? "").lineLimit(1)
                            Spacer()
                            if playback.sleepMinutes > 0 { Label(TVTextRole.quantity(playback.sleepMinutes, unit: "分钟".t), systemImage: "moon").fixedSize() }
                            else { Text(TVTextRole.quantity(playback.queue.count, unit: "首歌".t)).monospacedDigit().fixedSize() }
                        }.tvText(.caption).foregroundStyle(TVStyle.secondaryText)
                    }.padding(28).frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background(.black.opacity(0.14), in: RoundedRectangle(cornerRadius: 24))
                }.frame(maxHeight: .infinity)
            }.padding(.horizontal, TVStyle.margin).padding(.vertical, 36)
        }
        .background {
            GeometryReader { geometry in
                ZStack {
                    TVStyle.background
                    if let song = playback.song {
                        TVArtwork(url: library.client?.songCoverURL(song: song), title: song.album ?? song.title)
                            .frame(width: geometry.size.width, height: geometry.size.width)
                            .blur(radius: 100).opacity(0.35)
                    }
                    LinearGradient(colors: [.black.opacity(0.25), TVStyle.background.opacity(0.85)], startPoint: .top, endPoint: .bottom)
                }.frame(width: geometry.size.width, height: geometry.size.height).clipped()
            }.ignoresSafeArea()
        }
        .onExitCommand(perform: onClose)
        .onAppear { playFocused = true }
        .onChange(of: playback.song?.id) { _, id in if id == nil { onClose() } }
        .sheet(isPresented: $showInfo) { if let song = playback.song { TVSongInfoView(song: song).tvControls() } }
        .sheet(isPresented: $showAdd) { if let song = playback.song { TVAddToPlaylistView(song: song).tvControls() } }
    }

    /// 封面按可用高度收缩，长歌名与控制区不会被挤出 1080p 画面。
    private func artworkSize(_ size: CGSize) -> CGFloat { min(360, max(220, size.height * 0.33)) }

    /// 辅助开关保留文字与状态播报，收藏不再只藏在长按菜单里。
    private func accessory(_ symbol: String, title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).frame(width: 30, height: 25)
                .overlay(alignment: .bottom) { if selected { Circle().fill(TVStyle.accent).frame(width: 5, height: 5).offset(y: 10) } }
        }.accessibilityLabel(title.t).accessibilityValue(selected ? "开启".t : "关闭".t)
    }

    private var queue: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 8) {
                    ForEach(Array(playback.queue.enumerated()), id: \.offset) { index, song in
                        Button { playback.load(at: index) } label: {
                            HStack(spacing: 16) {
                                Text(index == playback.index ? "♫" : "\(index + 1)").tvText(.caption).monospacedDigit()
                                    .foregroundStyle(index == playback.index ? TVStyle.accent : .secondary).frame(width: 30)
                                VStack(alignment: .leading, spacing: 7) {
                                    Text(song.title).tvText(.title).lineLimit(2)
                                    Text(song.artist ?? "").tvText(.secondary).foregroundStyle(TVStyle.secondaryText).lineLimit(1)
                                }.frame(maxWidth: .infinity, alignment: .leading)
                                Text(TVSongList.time(song.duration)).tvText(.caption).monospacedDigit().foregroundStyle(TVStyle.secondaryText)
                            }.foregroundStyle(.white)
                        }.buttonStyle(TVSongRowStyle()).id(index)
                            .contextMenu { Button("从队列移除".t) { playback.remove(at: index) } }
                    }
                }.padding(8)
            }.focusSection()
                .onAppear { proxy.scrollTo(playback.index, anchor: .center) }
        }
    }
}

/// 传输按钮采用固定且充足的焦点区域，播放动作是唯一的视觉主按钮。
private struct TVTransportStyle: ButtonStyle {
    var primary = false
    @Environment(\.isFocused) private var focused
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// 次要按钮聚焦时同样显示清晰轮廓，避免只依赖主按钮的白底。
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.system(size: primary ? 31 : 25, weight: .semibold))
            .frame(width: primary ? 86 : 66, height: primary ? 86 : 66)
            .foregroundStyle(primary ? TVStyle.background : .white)
            .background(primary ? Color.white : .white.opacity(focused ? 0.22 : 0.08), in: Circle())
            .overlay { Circle().stroke(focused ? .white : .clear, lineWidth: 3).padding(-7) }
            .scaleEffect(reduceMotion ? 1 : configuration.isPressed ? 0.95 : focused ? 1.06 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.16), value: focused)
    }
}

/// 遥控器聚焦进度条后可左右调整，直播和未知时长不提供无效跳转。
private struct TVPlaybackTimeline: View {
    @EnvironmentObject private var playback: TVPlayback
    @State private var focused = false

    private var seekable: Bool { playback.duration > 0 && playback.song?.id.hasPrefix("radio:") != true }
    private var fraction: Double { max(0, min(1, playback.position / max(playback.duration, 1))) }

    var body: some View {
        ZStack {
            VStack(spacing: 12) {
                GeometryReader { geometry in
                    ZStack(alignment: .leading) {
                        Capsule().fill(.white.opacity(0.18))
                        Capsule().fill(focused ? .white : TVStyle.accent).frame(width: geometry.size.width * fraction)
                        if focused { Circle().fill(.white).frame(width: 14, height: 14).offset(x: max(0, geometry.size.width * fraction - 7)) }
                    }
                }.frame(height: focused ? 6 : 4)
                HStack {
                    Text(TVSongList.time(playback.position))
                    Spacer()
                    Text(playback.song?.id.hasPrefix("radio:") == true ? "直播".t : seekable ? "−" + TVSongList.time(max(0, playback.duration - playback.position)) : "–:––")
                }.tvText(.caption).monospacedDigit().foregroundStyle(TVStyle.secondaryText)
                Text(focused ? "按左右键调整播放进度".t : " ")
                    .tvText(.caption).foregroundStyle(TVStyle.secondaryText).lineLimit(1)
            }.padding(.vertical, 12).padding(.horizontal, 10).accessibilityHidden(true)
            TVTimelineInput(enabled: seekable, value: TVSongList.time(playback.position) + " / " + TVSongList.time(playback.duration), focused: $focused,
                            seek: { playback.seek(playback.position + $0) }, toggle: playback.toggle)
        }
        .overlay { RoundedRectangle(cornerRadius: 10).stroke(focused ? .white.opacity(0.6) : .clear, lineWidth: 2).allowsHitTesting(false) }
    }
}

/// 进度区域消费左右方向键，调整时间时不会同时把焦点推到歌词区。
private struct TVTimelineInput: UIViewRepresentable {
    let enabled: Bool
    let value: String
    @Binding var focused: Bool
    let seek: (Double) -> Void
    let toggle: () -> Void

    /// 使用轻量原生焦点视图，避免电视默认按钮底板盖住进度文字。
    func makeUIView(context: Context) -> TVSeekView { TVSeekView() }

    /// 同步真实进度及无障碍信息，不主动改变用户当前焦点。
    func updateUIView(_ view: TVSeekView, context: Context) {
        view.isUserInteractionEnabled = enabled
        view.seek = seek; view.toggle = toggle; view.focusChanged = { focused = $0 }
        view.isAccessibilityElement = enabled
        view.accessibilityLabel = "播放进度".t
        view.accessibilityValue = value
        view.accessibilityHint = "按左右键调整播放进度".t
        view.accessibilityTraits = .adjustable
    }
}

/// 原生遥控器输入只拦截进度操作，上下键仍交给系统焦点引擎。
private final class TVSeekView: UIView {
    var seek: (Double) -> Void = { _ in }
    var toggle: () -> Void = {}
    var focusChanged: (Bool) -> Void = { _ in }
    override var canBecomeFocused: Bool { isUserInteractionEnabled }

    /// 左右方向只调整进度，上下方向才离开该区域，避免快进时焦点跳走。
    override func shouldUpdateFocus(in context: UIFocusUpdateContext) -> Bool {
        if context.previouslyFocusedView === self && (context.focusHeading.contains(.left) || context.focusHeading.contains(.right)) { return false }
        return super.shouldUpdateFocus(in: context)
    }

    /// 只报告实际焦点变动，歌词滚动和播放时钟不会反复申请焦点。
    override func didUpdateFocus(in context: UIFocusUpdateContext, with coordinator: UIFocusAnimationCoordinator) {
        super.didUpdateFocus(in: context, with: coordinator)
        focusChanged(isFocused)
    }

    /// 左右调整十秒，选择键切换播放，其余按键保持系统行为。
    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        let handled = presses.filter { [.leftArrow, .rightArrow, .select].contains($0.type) }
        for press in handled {
            if press.type == .select { toggle() }
            else { seek(press.type == .rightArrow ? 10 : -10) }
        }
        let remaining = presses.subtracting(handled)
        if !remaining.isEmpty { super.pressesBegan(remaining, with: event) }
    }

    /// 已消费按键的抬起事件不再次触发导航或点击。
    override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        let remaining = presses.filter { ![.leftArrow, .rightArrow, .select].contains($0.type) }
        if !remaining.isEmpty { super.pressesEnded(remaining, with: event) }
    }

    /// VoiceOver 上调与遥控器快进使用相同动作。
    override func accessibilityIncrement() { seek(10) }

    /// VoiceOver 下调与遥控器后退使用相同动作。
    override func accessibilityDecrement() { seek(-10) }
}

/// 歌词不再逐行套厚卡片；用户浏览歌词时暂停自动跟随，避免焦点被滚动带走。
private struct TVLyricsView: View {
    @EnvironmentObject private var playback: TVPlayback
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var following = true
    @FocusState private var focusedLine: Int?
    let onFollow: () -> Void

    var body: some View {
        VStack(spacing: 18) {
            if playback.lyricsLoading { ProgressView("正在查找歌词".t).frame(maxWidth: .infinity, maxHeight: .infinity) }
            else if playback.lyrics.isEmpty { TVEmptyState(title: "暂无歌词".t, message: "歌词可用时会显示在这里。".t, symbol: "text.alignleft") }
            else {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 16) {
                            ForEach(Array(playback.lyrics.enumerated()), id: \.offset) { index, line in
                                Button { if line.timestamp >= 0 { playback.seek(line.timestamp) } } label: {
                                    Text(line.text.isEmpty ? "♪" : line.text)
                                        .tvText(.section).lineSpacing(8)
                                        .foregroundStyle(index == playback.currentLyric ? .white : TVStyle.secondaryText)
                                        .fixedSize(horizontal: false, vertical: true)
                                        .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                                }.buttonStyle(TVSongRowStyle()).focused($focusedLine, equals: index).id(index)
                            }
                        }.padding(8).padding(.vertical, 45)
                    }
                    .onChange(of: focusedLine) { _, index in if index != nil { following = false } }
                    .onChange(of: playback.currentLyric) { _, index in
                        guard following, let index else { return }
                        withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.3)) { proxy.scrollTo(index, anchor: .center) }
                    }
                    .onChange(of: following) { _, enabled in
                        if enabled, let index = playback.currentLyric { proxy.scrollTo(index, anchor: .center) }
                    }
                    .onAppear { if let index = playback.currentLyric { proxy.scrollTo(index, anchor: .center) } }
                }
                if !following { Button("跟随歌词".t) { focusedLine = nil; onFollow(); following = true } }
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity)
        .onChange(of: playback.song?.id) { _, _ in following = true; focusedLine = nil }
    }
}
