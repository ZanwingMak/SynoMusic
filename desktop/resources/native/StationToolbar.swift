import AppKit
import WebKit

// The web interface supplies only the visible labels and opaque command IDs.
// Both toolbars dispatch to the same handlers in station-window.ts.
private struct ToolbarState: Decodable {
    struct Action: Decodable {
        let id: Int
        let label: String
        let checked: Bool
    }
    let brand: String
    let sidebar, mini, refresh, source, account: Action
    let sources, settings: [Action]
    let sidebarWidth: CGFloat
    let appearance: String
    let blocked: Bool
}

private typealias Command = @convention(c) (Int32) -> Void

private final class BrandView: NSView {
    private let icon = NSImageView()
    let title = NSTextField(labelWithString: "")
    let sidebar = NSButton()
    var columnWidth: CGFloat = 0 { didSet { needsLayout = true } }

    override init(frame: NSRect) {
        super.init(frame: frame)
        icon.image = NSApp.applicationIconImage
        icon.imageScaling = .scaleProportionallyUpOrDown
        icon.setAccessibilityElement(false)
        title.font = .systemFont(ofSize: 15, weight: .semibold)
        title.lineBreakMode = .byTruncatingTail
        sidebar.image = NSImage(systemSymbolName: "sidebar.left", accessibilityDescription: nil)
        sidebar.isBordered = false
        addSubview(icon)
        addSubview(title)
        addSubview(sidebar)
    }

    required init?(coder: NSCoder) { nil }

    override func hitTest(_ point: NSPoint) -> NSView? {
        sidebar.hitTest(convert(point, from: superview))
    }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        // Revealing the traffic lights can move a toolbar ancestor without
        // resizing this item. Invalidate layout on those moves as well.
        let center = NotificationCenter.default
        center.removeObserver(self, name: NSView.frameDidChangeNotification, object: nil)
        guard window != nil else { return }
        var ancestor: NSView? = self
        while let view = ancestor {
            center.addObserver(self, selector: #selector(toolbarMoved(_:)),
                               name: NSView.frameDidChangeNotification, object: view)
            ancestor = view.superview
        }
        needsLayout = true
    }

    @objc private func toolbarMoved(_ note: Notification) {
        needsLayout = true
    }

    override func layout() {
        super.layout()
        let start = convert(.zero as NSPoint, to: nil).x
        let left = max(0, 26 - start)
        let available = columnWidth - start
        let toggleWidth: CGFloat = 26
        let gap: CGFloat = 8
        let labelWidth = title.intrinsicContentSize.width.rounded(.up)
        let labelX = left + 31
        // Keep the toggle inside the column. Use the outer margin first,
        // then truncate the label if AppKit reserves more space than usual.
        let preferredX = min(bounds.width, available - 26) - toggleWidth
        let limitX = min(bounds.width, available - 2) - toggleWidth
        let toggleX = min(limitX, max(preferredX, labelX + labelWidth + gap))
        let height = title.intrinsicContentSize.height
        let iconSize: CGFloat = 28
        let iconY = (bounds.midY - iconSize / 2).rounded()
        icon.frame = NSRect(x: left, y: iconY, width: iconSize, height: iconSize)
        let textRect = NSRect(x: labelX, y: ((bounds.height - height) / 2).rounded(),
                              width: max(0, min(labelWidth, toggleX - gap - labelX)), height: height)
        title.frame = title.frame(forAlignmentRect: textRect)
        sidebar.frame = NSRect(x: toggleX, y: 0, width: toggleWidth, height: bounds.height)
    }
}

// mygo assumes that a hidden title bar has an empty toolbar and explicitly
// opts it into auto-hide. Keep AppKit's proposed presentation options instead,
// forwarding all other window events (including close-to-tray) to mygo.
private final class ToolbarWindowDelegate: NSObject, NSWindowDelegate {
    let original: NSWindowDelegate?
    init(_ delegate: NSWindowDelegate?) { original = delegate }

    func window(_ window: NSWindow, willUseFullScreenPresentationOptions options: NSApplication.PresentationOptions) -> NSApplication.PresentationOptions {
        options.subtracting(.autoHideToolbar)
    }

    override func responds(to selector: Selector!) -> Bool {
        super.responds(to: selector) || original?.responds(to: selector) == true
    }

    override func forwardingTarget(for selector: Selector!) -> Any? { original }
}

private final class StationToolbar: NSObject, NSToolbarDelegate {
    private let delegate: ToolbarWindowDelegate
    private let bar = NSToolbar(identifier: "SynoMusic.AudioStation")
    private let leading = BrandView(frame: NSRect(x: 0, y: 0, width: 218, height: 28))
    private let mini = NSButton()
    private let refresh = NSButton()
    private let source = NSButton()
    private let account = NSButton()
    private let tools = NSStackView()
    private let command: Command
    private weak var web: WKWebView?
    private let originalStyle: NSWindow.ToolbarStyle
    private let originalAppearance: NSAppearance?
    private let originalTransparency: Bool
    private let constraints: [NSLayoutConstraint]
    private var model: ToolbarState
    private let leftID = NSToolbarItem.Identifier("SynoMusic.brand")
    private let rightID = NSToolbarItem.Identifier("SynoMusic.account")

    init?(window: NSWindow, state: ToolbarState, command: @escaping Command) {
        guard let content = window.contentView,
              let web = content.subviews.compactMap({ $0 as? WKWebView }).first,
              let guide = window.contentLayoutGuide as? NSLayoutGuide else { return nil }
        delegate = ToolbarWindowDelegate(window.delegate)
        self.web = web
        self.command = command
        model = state
        originalStyle = window.toolbarStyle
        originalAppearance = window.appearance
        originalTransparency = window.titlebarAppearsTransparent
        // AppKit maintains this guide during native full-screen transitions.
        constraints = [
            web.topAnchor.constraint(equalTo: guide.topAnchor),
            web.bottomAnchor.constraint(equalTo: content.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: content.trailingAnchor)
        ]
        super.init()
        tools.orientation = .horizontal
        tools.spacing = 12
        tools.edgeInsets = NSEdgeInsets(top: 0, left: 8, bottom: 0, right: 8)
        for button in [mini, refresh, source, account] {
            button.isBordered = false
            button.heightAnchor.constraint(equalToConstant: 28).isActive = true
            tools.addArrangedSubview(button)
        }
        for button in [mini, refresh] {
            button.widthAnchor.constraint(equalToConstant: 26).isActive = true
            button.imagePosition = .imageOnly
        }
        mini.image = NSImage(systemSymbolName: "pip.enter", accessibilityDescription: nil)
        refresh.image = NSImage(systemSymbolName: "arrow.clockwise", accessibilityDescription: nil)
        for button in [source, account] {
            button.font = .systemFont(ofSize: 13, weight: .medium)
            button.image = NSImage(systemSymbolName: "chevron.down", accessibilityDescription: nil)
            button.imagePosition = .imageTrailing
            button.lineBreakMode = .byTruncatingTail
            button.widthAnchor.constraint(lessThanOrEqualToConstant: 190).isActive = true
        }
        apply(state, to: window)
        bar.delegate = self
        bar.displayMode = .iconOnly
        bar.allowsUserCustomization = false
        window.titlebarAppearsTransparent = false
        window.delegate = delegate
        window.toolbarStyle = .unifiedCompact
        window.toolbar = bar
        web.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate(constraints)
    }

    func detach(from window: NSWindow) {
        NSLayoutConstraint.deactivate(constraints)
        web?.translatesAutoresizingMaskIntoConstraints = true
        if window.delegate === delegate { window.delegate = delegate.original }
        window.toolbar = nil
        window.toolbarStyle = originalStyle
        window.appearance = originalAppearance
        window.titlebarAppearsTransparent = originalTransparency
        if let content = window.contentView { web?.frame = content.bounds }
    }

    func apply(_ state: ToolbarState, to window: NSWindow) {
        model = state
        switch state.appearance {
        case "dark": window.appearance = NSAppearance(named: .darkAqua)
        case "light": window.appearance = NSAppearance(named: .aqua)
        default: window.appearance = originalAppearance
        }
        leading.title.stringValue = state.brand
        leading.columnWidth = state.sidebarWidth
        leading.sidebar.contentTintColor = state.sidebar.checked ? nil : .controlAccentColor
        source.image = NSImage(systemSymbolName: state.sources.isEmpty ? "plus" : "chevron.down", accessibilityDescription: nil)
        source.imagePosition = state.sources.isEmpty ? .imageLeading : .imageTrailing
        source.title = state.source.label
        account.title = state.account.label
        for (button, item) in [(leading.sidebar, state.sidebar),
                               (mini, state.mini), (refresh, state.refresh),
                               (source, state.source), (account, state.account)] {
            button.setAccessibilityLabel(item.label)
            button.toolTip = item.label
            button.isEnabled = !state.blocked
            button.tag = item.id
            button.target = self
            button.action = #selector(performAction(_:))
        }
    }

    @objc private func performAction(_ sender: NSButton) {
        let entries = sender === account ? model.settings : sender === source ? model.sources : []
        guard !entries.isEmpty else { command(Int32(sender.tag)); return }
        let menu = NSMenu()
        for entry in entries {
            if entry.id < 0 { menu.addItem(.separator()); continue }
            let item = menu.addItem(withTitle: entry.label, action: #selector(selected(_:)), keyEquivalent: "")
            item.tag = entry.id
            item.target = self
            item.state = entry.checked ? .on : .off
        }
        menu.popUp(positioning: nil, at: NSPoint(x: 0, y: sender.isFlipped ? sender.bounds.maxY : 0), in: sender)
    }

    @objc private func selected(_ item: NSMenuItem) { command(Int32(item.tag)) }

    func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
        [leftID, .flexibleSpace, rightID]
    }

    func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
        toolbarDefaultItemIdentifiers(toolbar)
    }

    func toolbar(_ toolbar: NSToolbar, itemForItemIdentifier id: NSToolbarItem.Identifier,
                 willBeInsertedIntoToolbar flag: Bool) -> NSToolbarItem? {
        let item = NSToolbarItem(itemIdentifier: id)
        item.autovalidates = false
        item.isBordered = false
        item.view = id == leftID ? leading : tools
        item.label = id == leftID ? model.brand : model.account.label
        return item
    }
}

private var station: StationToolbar?

@_cdecl("synomusic_station_toolbar")
public func stationToolbar(_ handle: UnsafeRawPointer, _ json: UnsafePointer<CChar>,
                           _ send: @escaping @convention(c) (Int32) -> Void) -> Int32 {
    let window = Unmanaged<NSWindow>.fromOpaque(handle).takeUnretainedValue()
    if json.pointee == 0 {
        station?.detach(from: window)
        station = nil
        return 0
    }
    guard let state = try? JSONDecoder().decode(ToolbarState.self, from: Data(bytes: json, count: strlen(json))) else { return 0 }
    if let station { station.apply(state, to: window) }
    else { station = StationToolbar(window: window, state: state, command: send) }
    return station == nil ? 0 : 1
}
