import SwiftUI

/// 电视文字按信息角色选用六档字号，系统字体负责中西文混排与字偶距。
enum TVTextRole {
    case display, page, section, title, body, secondary, caption

    /// 数量与单位保持同一行，使用当前语言的数字格式而不改写媒体资料。
    @MainActor static func quantity(_ value: Int, unit: String) -> String {
        value.formatted(.number.locale(Locale(identifier: LanguageManager.shared.current.lookupCode))) + "\u{00A0}" + unit
    }

    var size: CGFloat {
        switch self {
        case .display: 52
        case .page: 40
        case .section: 32
        case .title, .body: 26
        case .secondary: 22
        case .caption: 20
        }
    }

    var weight: Font.Weight {
        switch self {
        case .display, .page, .section: .semibold
        case .title: .medium
        case .body, .secondary, .caption: .regular
        }
    }

    var leading: CGFloat {
        switch self {
        case .display, .page: 2
        case .section, .title: 4
        case .body: 6
        case .secondary, .caption: 3
        }
    }

    var relativeStyle: Font.TextStyle {
        switch self {
        case .display: .largeTitle
        case .page: .title
        case .section: .title2
        case .title: .headline
        case .body: .body
        case .secondary: .subheadline
        case .caption: .caption
        }
    }
}

/// 字号跟随系统文字设置，辅助文字在粗体偏好下提高字重。
private struct TVTextStyle: ViewModifier {
    let role: TVTextRole
    @ScaledMetric private var size: CGFloat
    @Environment(\.legibilityWeight) private var legibilityWeight

    /// 将每个角色绑定到对应的系统文字尺度，避免放大时仍保留固定行高。
    init(role: TVTextRole) {
        self.role = role
        _size = ScaledMetric(wrappedValue: role.size, relativeTo: role.relativeStyle)
    }

    /// 为多行文字保留行间留白，使用者只需负责内容分组和对齐。
    func body(content: Content) -> some View {
        content.font(.system(size: size, weight: legibilityWeight == .bold ? .semibold : role.weight))
            .lineSpacing(role.leading)
    }
}

extension View {
    /// 统一电视端文字层级，不改变原始标题、歌词或用户输入的内容。
    func tvText(_ role: TVTextRole) -> some View { modifier(TVTextStyle(role: role)) }
}
