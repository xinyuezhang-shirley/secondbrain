import AppKit

enum RoomChrome {
    static let width: CGFloat = 430
    static var roomHeight: CGFloat { (RoomLayout.artHeight / RoomLayout.artWidth) * width }
    static let statusHeight: CGFloat = 92
    static var height: CGFloat { roomHeight + statusHeight }
    static let topMargin: CGFloat = 8
    static let rightMargin: CGFloat = 24

    /// Just under app windows (level -1). Desktop icons live around
    /// `desktopIconWindow` (~ -2e9); using that slot lets the system clamp us
    /// back to 0. -1 stays above the wallpaper and icons, below every window.
    static var windowLevel: NSWindow.Level {
        NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.normalWindow)) - 1)
    }

    static func defaultFrame(on screen: NSScreen) -> NSRect {
        let area = screen.visibleFrame
        return NSRect(
            x: area.maxX - width - rightMargin,
            y: area.maxY - height - topMargin,
            width: width,
            height: height
        )
    }
}

final class RoomWindow: NSWindow {
    init(content: NSView) {
        super.init(
            contentRect: NSRect(origin: .zero, size: NSSize(width: RoomChrome.width, height: RoomChrome.height)),
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
        isMovableByWindowBackground = false
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        contentView = content
        level = RoomChrome.windowLevel
    }

    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}
