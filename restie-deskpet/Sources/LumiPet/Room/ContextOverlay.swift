import AppKit

private final class OverlayPanel: NSWindow {
    override var canBecomeKey: Bool { true }
}

final class ContextOverlay: NSObject {
    private let window: OverlayPanel
    private let label: NSTextField
    private(set) var isVisible = false
    var onSpeed: ((Double) -> Void)?
    var onJumpHour: ((Int) -> Void)?
    var onResetNow: (() -> Void)?

    override init() {
        label = NSTextField(wrappingLabelWithString: "Mycoto context…")
        label.font = NSFont.monospacedSystemFont(ofSize: 11, weight: .regular)
        label.textColor = NSColor(calibratedWhite: 0.92, alpha: 1)
        label.backgroundColor = .clear
        label.drawsBackground = false
        label.isBezeled = false
        label.isEditable = false
        label.lineBreakMode = .byWordWrapping

        let box = NSView(frame: NSRect(x: 0, y: 0, width: 360, height: 520))
        box.wantsLayer = true
        box.layer?.backgroundColor = NSColor(calibratedRed: 0.08, green: 0.09, blue: 0.12, alpha: 0.94).cgColor
        box.layer?.cornerRadius = 8
        box.layer?.borderWidth = 1
        box.layer?.borderColor = NSColor(calibratedWhite: 1, alpha: 0.12).cgColor
        label.frame = NSRect(x: 12, y: 118, width: 336, height: 390)
        box.addSubview(label)

        window = OverlayPanel(
            contentRect: box.bounds,
            styleMask: [.borderless, .resizable],
            backing: .buffered,
            defer: false
        )
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = true
        window.level = .floating
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.isReleasedWhenClosed = false
        window.isMovableByWindowBackground = true
        window.minSize = NSSize(width: 280, height: 280)
        window.contentView = box
        box.autoresizingMask = [.width, .height]
        label.autoresizingMask = [.width, .height]
        super.init()

        let speeds = NSStackView(views: [
            self.chip("1×", #selector(speed1)),
            self.chip("60×", #selector(speed60)),
            self.chip("600×", #selector(speed600))
        ])
        speeds.orientation = .horizontal
        speeds.spacing = 6
        speeds.frame = NSRect(x: 12, y: 78, width: 336, height: 28)
        box.addSubview(speeds)

        let jumps = NSStackView(views: [
            self.chip("dawn", #selector(jumpDawn)),
            self.chip("noon", #selector(jumpNoon)),
            self.chip("sunset", #selector(jumpSunset)),
            self.chip("night", #selector(jumpNight)),
            self.chip("now", #selector(resetNow))
        ])
        jumps.orientation = .horizontal
        jumps.spacing = 6
        jumps.frame = NSRect(x: 12, y: 44, width: 336, height: 28)
        box.addSubview(jumps)

        let hint = NSTextField(labelWithString: "Time warp  ·  room lighting follows the sun")
        hint.font = NSFont.systemFont(ofSize: 10)
        hint.textColor = NSColor(calibratedWhite: 0.7, alpha: 1)
        hint.frame = NSRect(x: 12, y: 14, width: 336, height: 18)
        box.addSubview(hint)
    }

    private func chip(_ title: String, _ sel: Selector) -> NSButton {
        let button = NSButton(title: title, target: self, action: sel)
        button.bezelStyle = .rounded
        button.font = NSFont.systemFont(ofSize: 11, weight: .medium)
        button.setButtonType(.momentaryPushIn)
        return button
    }

    @objc private func speed1() { onSpeed?(1) }
    @objc private func speed60() { onSpeed?(60) }
    @objc private func speed600() { onSpeed?(600) }
    @objc private func jumpDawn() { onJumpHour?(6) }
    @objc private func jumpNoon() { onJumpHour?(12) }
    @objc private func jumpSunset() { onJumpHour?(18) }
    @objc private func jumpNight() { onJumpHour?(22) }
    @objc private func resetNow() { onResetNow?() }

    func setText(_ text: String) {
        label.stringValue = text
    }

    func toggle(relativeTo room: NSWindow) {
        if isVisible { hide() } else { show(relativeTo: room) }
    }

    func show(relativeTo room: NSWindow) {
        reposition(relativeTo: room)
        window.orderFrontRegardless()
        isVisible = true
        try? Data().write(to: MycotoPaths.overlayFlag)
    }

    func hide() {
        window.orderOut(nil)
        isVisible = false
        try? FileManager.default.removeItem(at: MycotoPaths.overlayFlag)
    }

    func followFlag(relativeTo room: NSWindow) {
        if FileManager.default.fileExists(atPath: MycotoPaths.overlayFlag.path) {
            show(relativeTo: room)
        }
    }

    func reposition(relativeTo room: NSWindow) {
        let gap: CGFloat = 10
        let size = window.frame.size
        var origin = NSPoint(x: room.frame.minX - size.width - gap, y: room.frame.minY)
        if let area = (room.screen ?? NSScreen.main)?.visibleFrame {
            if origin.x < area.minX {
                origin.x = min(room.frame.maxX + gap, area.maxX - size.width)
            }
            origin.y = min(max(origin.y, area.minY), area.maxY - size.height)
        }
        window.setFrameOrigin(origin)
    }
}
