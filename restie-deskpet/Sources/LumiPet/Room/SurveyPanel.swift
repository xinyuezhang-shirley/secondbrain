import AppKit

/// Once. She learns the hobbies she will grow, a next bit, and the tasks you keep here.
final class SurveyPanel: NSObject {
    private let window: RoomKeyPanel
    private let hobbies = NSTextField(string: "")
    private let next = NSTextField(string: "")
    private let tasks = NSTextField(string: "")
    private(set) var isVisible = false
    var onDone: (() -> Void)?

    override init() {
        window = RoomKeyPanel(
            contentRect: NSRect(x: 0, y: 0, width: 400, height: 340),
            styleMask: [.borderless, .resizable, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        super.init()
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = true
        window.level = RoomChrome.windowLevel
        window.isMovableByWindowBackground = true
        window.minSize = NSSize(width: 320, height: 280)
        window.isReleasedWhenClosed = false

        let box = NSView(frame: NSRect(x: 0, y: 0, width: 400, height: 340))
        box.wantsLayer = true
        box.layer?.backgroundColor = NSColor(calibratedRed: 0.10, green: 0.10, blue: 0.14, alpha: 0.96).cgColor
        box.layer?.cornerRadius = 8
        box.layer?.borderWidth = 1
        box.layer?.borderColor = NSColor(calibratedWhite: 1, alpha: 0.14).cgColor
        box.autoresizingMask = [.width, .height]
        window.contentView = box

        func label(_ text: String, y: CGFloat) -> NSTextField {
            let field = NSTextField(wrappingLabelWithString: text)
            field.font = NSFont(name: "Menlo", size: 10) ?? NSFont.monospacedSystemFont(ofSize: 10, weight: .regular)
            field.textColor = MycotoInk.mute
            field.frame = NSRect(x: 16, y: y, width: 368, height: 28)
            field.autoresizingMask = [.width, .minYMargin]
            box.addSubview(field)
            return field
        }

        let title = NSTextField(labelWithString: "What should I grow?")
        title.font = NSFont(name: "Menlo-Bold", size: 13) ?? NSFont.monospacedSystemFont(ofSize: 13, weight: .bold)
        title.textColor = MycotoInk.bone
        title.frame = NSRect(x: 16, y: 306, width: 330, height: 18)
        title.autoresizingMask = [.width, .minYMargin]
        box.addSubview(title)

        let close = NSButton(title: "×", target: self, action: #selector(hide))
        close.isBordered = false
        close.font = NSFont.systemFont(ofSize: 18, weight: .medium)
        close.contentTintColor = NSColor(calibratedWhite: 0.85, alpha: 1)
        close.frame = NSRect(x: 356, y: 302, width: 28, height: 24)
        close.autoresizingMask = [.minXMargin, .minYMargin]
        box.addSubview(close)

        label("Hobbies or projects I should have too (comma list)", y: 274)
        style(hobbies, y: 248, placeholder: "poems, drawing, photography…")
        box.addSubview(hobbies)

        label("A tiny next bit for the first one, if you know it", y: 214)
        style(next, y: 188, placeholder: "one sentence of the short story")
        box.addSubview(next)

        label("Tasks on your plate — they go in your Obsidian Task Inbox", y: 154)
        style(tasks, y: 128, placeholder: "paper revision, laundry, leetcode…")
        box.addSubview(tasks)

        let save = NSButton(title: "that's us", target: self, action: #selector(submit))
        save.isBordered = false
        save.font = NSFont(name: "Menlo-Bold", size: 11) ?? NSFont.monospacedSystemFont(ofSize: 11, weight: .bold)
        save.contentTintColor = MycotoInk.bone
        save.wantsLayer = true
        save.layer?.backgroundColor = MycotoInk.screen.cgColor
        save.layer?.borderWidth = 1
        save.layer?.borderColor = MycotoInk.pink.cgColor
        save.frame = NSRect(x: 16, y: 20, width: 100, height: 26)
        box.addSubview(save)

        let later = NSButton(title: "later", target: self, action: #selector(hide))
        later.isBordered = false
        later.font = NSFont(name: "Menlo", size: 11) ?? NSFont.monospacedSystemFont(ofSize: 11, weight: .regular)
        later.contentTintColor = MycotoInk.mute
        later.frame = NSRect(x: 124, y: 20, width: 60, height: 26)
        box.addSubview(later)
    }

    func show(relativeTo room: NSWindow) {
        guard !HobbyBook.shared.surveyDone else { return }
        let gap: CGFloat = 12
        var origin = NSPoint(x: room.frame.minX - 412, y: room.frame.minY)
        if let area = room.screen?.visibleFrame, origin.x < area.minX {
            origin.x = min(room.frame.maxX + gap, area.maxX - 400)
        }
        window.setFrameOrigin(origin)
        window.makeKeyAndOrderFront(nil)
        isVisible = true
        window.makeFirstResponder(hobbies)
    }

    @objc func hide() {
        window.orderOut(nil)
        isVisible = false
    }

    @objc private func submit() {
        let names = HobbyBook.shared.learnLoose(hobbies.stringValue)
        if names.isEmpty {
            hobbies.placeholderString = "name at least one hobby or project"
            return
        }
        if let first = names.first, !next.stringValue.trimmingCharacters(in: .whitespaces).isEmpty {
            HobbyBook.shared.setNext(first.id, next.stringValue)
        }
        _ = TaskBook.shared.addList(tasks.stringValue)
        HobbyBook.shared.surveyDone = true
        hide()
        onDone?()
    }

    private func style(_ field: NSTextField, y: CGFloat, placeholder: String) {
        field.placeholderString = placeholder
        field.font = NSFont(name: "Menlo", size: 12) ?? NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)
        field.frame = NSRect(x: 16, y: y, width: 368, height: 24)
        field.autoresizingMask = [.width, .minYMargin]
    }
}
