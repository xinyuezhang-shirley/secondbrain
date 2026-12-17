import AppKit

final class RoomKeyPanel: NSPanel {
    override var canBecomeKey: Bool { true }
}

final class RoomPanel: NSObject {
    private let window: RoomKeyPanel
    private let chrome = NSView()
    private let titleLabel = NSTextField(labelWithString: "")
    private let hintLabel = NSTextField(wrappingLabelWithString: "")
    private let scroll = NSTextView.scrollableTextView()
    private let addField = NSTextField(string: "")
    private let addButton = NSButton(title: "add", target: nil, action: nil)
    private let closeButton = NSButton(title: "×", target: nil, action: nil)
    var onAdd: ((String) -> Void)?
    private(set) var isVisible = false
    private var pinned = false
    private var allowAdd = false
    private var defaultSize = NSSize(width: 400, height: 460)

    private var bodyView: NSTextView { scroll.documentView as! NSTextView }

    override init() {
        window = RoomKeyPanel(
            contentRect: NSRect(origin: .zero, size: defaultSize),
            styleMask: [.borderless, .resizable, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        super.init()

        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = true
        window.level = RoomChrome.windowLevel
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.isReleasedWhenClosed = false
        window.isMovableByWindowBackground = true
        window.minSize = NSSize(width: 280, height: 220)
        window.maxSize = NSSize(width: 720, height: 900)

        chrome.wantsLayer = true
        chrome.layer?.backgroundColor = NSColor(calibratedRed: 0.10, green: 0.10, blue: 0.14, alpha: 0.96).cgColor
        chrome.layer?.cornerRadius = 8
        chrome.layer?.borderWidth = 1
        chrome.layer?.borderColor = NSColor(calibratedWhite: 1, alpha: 0.14).cgColor
        chrome.autoresizingMask = [.width, .height]
        window.contentView = chrome

        titleLabel.font = NSFont(name: "Menlo-Bold", size: 13) ?? NSFont.monospacedSystemFont(ofSize: 13, weight: .bold)
        titleLabel.textColor = MycotoInk.bone
        titleLabel.drawsBackground = false
        chrome.addSubview(titleLabel)

        hintLabel.font = NSFont(name: "Menlo", size: 10) ?? NSFont.monospacedSystemFont(ofSize: 10, weight: .regular)
        hintLabel.textColor = MycotoInk.mute
        hintLabel.maximumNumberOfLines = 2
        hintLabel.lineBreakMode = .byWordWrapping
        chrome.addSubview(hintLabel)

        closeButton.isBordered = false
        closeButton.font = NSFont.systemFont(ofSize: 18, weight: .medium)
        closeButton.contentTintColor = NSColor(calibratedWhite: 0.85, alpha: 1)
        closeButton.toolTip = "Close"
        closeButton.target = self
        closeButton.action = #selector(hide)
        chrome.addSubview(closeButton)

        scroll.drawsBackground = false
        scroll.borderType = .noBorder
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.scrollerStyle = .overlay
        bodyView.drawsBackground = false
        bodyView.backgroundColor = .clear
        bodyView.isEditable = false
        bodyView.isSelectable = true
        bodyView.textContainerInset = NSSize(width: 2, height: 6)
        bodyView.textContainer?.lineFragmentPadding = 4
        bodyView.isHorizontallyResizable = false
        bodyView.isVerticallyResizable = true
        bodyView.textContainer?.widthTracksTextView = true
        chrome.addSubview(scroll)

        addField.placeholderString = "add a hobby or plan…"
        addField.font = NSFont(name: "Menlo", size: 11) ?? NSFont.monospacedSystemFont(ofSize: 11, weight: .regular)
        addField.target = self
        addField.action = #selector(addClicked)
        chrome.addSubview(addField)

        addButton.isBordered = false
        addButton.font = NSFont(name: "Menlo-Bold", size: 11) ?? NSFont.monospacedSystemFont(ofSize: 11, weight: .bold)
        addButton.contentTintColor = MycotoInk.bone
        addButton.wantsLayer = true
        addButton.layer?.backgroundColor = MycotoInk.screen.cgColor
        addButton.layer?.borderWidth = 1
        addButton.layer?.borderColor = MycotoInk.pink.cgColor
        addButton.target = self
        addButton.action = #selector(addClicked)
        chrome.addSubview(addButton)

        NotificationCenter.default.addObserver(self, selector: #selector(windowMoved), name: NSWindow.didMoveNotification, object: window)
        NotificationCenter.default.addObserver(self, selector: #selector(windowResized), name: NSWindow.didResizeNotification, object: window)
    }

    func show(
        title: String,
        hint: String,
        body: String,
        relativeTo room: NSWindow,
        allowAdd: Bool = false,
        size: NSSize? = nil
    ) {
        show(title: title, hint: hint, attributed: ShelfType.plain(body), relativeTo: room, allowAdd: allowAdd, size: size)
    }

    func show(
        title: String,
        hint: String,
        attributed: NSAttributedString,
        relativeTo room: NSWindow,
        allowAdd: Bool = false,
        size: NSSize? = nil
    ) {
        titleLabel.stringValue = title
        hintLabel.stringValue = hint
        bodyView.textStorage?.setAttributedString(attributed)
        self.allowAdd = allowAdd
        addField.isHidden = !allowAdd
        addButton.isHidden = !allowAdd
        if let size { defaultSize = size }
        if !isVisible {
            pinned = false
            var frame = window.frame
            frame.size = defaultSize
            window.setFrame(frame, display: false)
            position(relativeTo: room)
        }
        layoutChrome()
        window.orderFrontRegardless()
        isVisible = true
    }

    func setBody(_ body: String) {
        bodyView.textStorage?.setAttributedString(ShelfType.plain(body))
    }

    func setAttributed(_ body: NSAttributedString) {
        bodyView.textStorage?.setAttributedString(body)
    }

    @objc private func addClicked() {
        let text = addField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        addField.stringValue = ""
        onAdd?(text)
    }

    @objc func hide() {
        window.orderOut(nil)
        isVisible = false
        pinned = false
    }

    func toggle(title: String, hint: String, body: String, relativeTo room: NSWindow) {
        if isVisible {
            hide()
            return
        }
        show(title: title, hint: hint, body: body, relativeTo: room)
    }

    func reposition(relativeTo room: NSWindow) {
        guard isVisible, !pinned else { return }
        position(relativeTo: room)
    }

    @objc private func windowMoved(_ note: Notification) {
        guard isVisible else { return }
        pinned = true
    }

    @objc private func windowResized(_ note: Notification) {
        guard isVisible else { return }
        pinned = true
        layoutChrome()
    }

    private func layoutChrome() {
        chrome.frame = NSRect(origin: .zero, size: window.frame.size)
        let w = max(window.frame.width, 1)
        let h = max(window.frame.height, 1)
        titleLabel.frame = NSRect(x: 16, y: h - 34, width: w - 56, height: 18)
        hintLabel.frame = NSRect(x: 16, y: h - 58, width: w - 32, height: 22)
        closeButton.frame = NSRect(x: w - 36, y: h - 36, width: 28, height: 24)
        let footer: CGFloat = allowAdd ? 48 : 14
        scroll.frame = NSRect(x: 12, y: footer, width: w - 24, height: max(80, h - 70 - footer))
        bodyView.frame.size.width = scroll.contentSize.width
        bodyView.textContainer?.containerSize = NSSize(width: max(80, scroll.contentSize.width - 8), height: .greatestFiniteMagnitude)
        if allowAdd {
            addField.frame = NSRect(x: 16, y: 14, width: w - 92, height: 24)
            addButton.frame = NSRect(x: w - 68, y: 14, width: 52, height: 24)
        }
    }

    private func position(relativeTo room: NSWindow) {
        let gap: CGFloat = 12
        let size = window.frame.size
        var origin = NSPoint(x: room.frame.minX - size.width - gap, y: room.frame.minY)
        if let area = room.screen?.visibleFrame {
            if origin.x < area.minX {
                origin.x = min(room.frame.maxX + gap, area.maxX - size.width)
            }
            origin.y = min(max(origin.y, area.minY), area.maxY - size.height)
        }
        window.setFrameOrigin(origin)
    }
}

enum ShelfType {
    static func plain(_ text: String) -> NSAttributedString {
        attr(text, size: 12, weight: .regular, color: MycotoInk.bone)
    }

    static func collection(
        hobbies: [Hobby],
        tasks: [MycotoTask] = [],
        keepsakes: [Keepsake] = [],
        keeps: [KeptThing],
        pages: [String],
        lessons: [String] = [],
        craft: [CraftProject] = []
    ) -> NSAttributedString {
        let out = NSMutableAttributedString()
        if !craft.isEmpty {
            out.append(section("HER OWN PROJECTS"))
            for item in craft {
                out.append(attr(item.project + "\n", size: 13, weight: .bold, color: MycotoInk.bone))
                out.append(pair(item.hobbyName, MycotoMind.stage(item), emphasize: false))
                if let piece = item.lastPiece {
                    out.append(pair("last", piece, emphasize: false))
                }
                if !item.finished.isEmpty {
                    out.append(pair("done", item.finished.joined(separator: "; "), emphasize: false))
                }
                out.append(attr("\n", size: 6, color: .clear))
            }
        }
        if !lessons.isEmpty {
            out.append(section("WHAT SHE'S LEARNED ABOUT YOU"))
            for lesson in lessons {
                out.append(attr("• \(lesson)\n", size: 11, color: MycotoInk.bone))
            }
            out.append(attr("\n", size: 6, color: .clear))
        }
        if hobbies.isEmpty {
            out.append(attr("Nothing kept yet.\nTell her a hobby in the survey, chat, or add one below.\n", size: 12, color: MycotoInk.mute))
        } else {
            out.append(section("PROJECTS SHE IS GROWING"))
            for hobby in hobbies {
                out.append(attr(hobby.name + "\n", size: 14, weight: .bold, color: MycotoInk.bone))
                if let goal = hobby.yearlyGoal, !goal.isEmpty {
                    out.append(pair("year", goal, emphasize: false))
                }
                out.append(pair("next", hobby.restart, emphasize: true))
                if let stopped = hobby.stoppedNote, hobby.stoppedTold == true {
                    out.append(pair("left", stopped, emphasize: false))
                }
                if let last = hobby.lastWorked {
                    out.append(pair("last", HobbyBook.shared.agoPublic(last), emphasize: false))
                } else {
                    out.append(pair("last", "you have not told her yet", emphasize: false))
                }
                out.append(attr("\n", size: 8, color: .clear))
            }
        }
        if !tasks.isEmpty {
            out.append(section("YOUR LIST"))
            for task in tasks {
                out.append(attr("• \(task.title)\n", size: 12, color: MycotoInk.bone))
            }
            out.append(attr("\n", size: 6, color: .clear))
        }
        if !keepsakes.isEmpty {
            out.append(section("SHE BROUGHT BACK"))
            for item in keepsakes {
                out.append(attr(item.title + "\n", size: 13, weight: .bold, color: MycotoInk.bone))
                out.append(attr(item.story + "\n\n", size: 11, color: MycotoInk.mute))
            }
        }
        if !keeps.isEmpty {
            out.append(section("KEEPING IN MIND"))
            for item in keeps.suffix(6) {
                out.append(attr("• \(item.phrase)\n", size: 11, color: MycotoInk.bone))
            }
            out.append(attr("\n", size: 6, color: .clear))
        }
        if !pages.isEmpty {
            out.append(section("PAGES SHE WROTE"))
            for page in pages {
                out.append(attr(page + "\n", size: 11, color: MycotoInk.mute))
            }
        }
        return out
    }

    private static func section(_ title: String) -> NSAttributedString {
        attr(title + "\n", size: 10, weight: .bold, color: MycotoInk.pink)
    }

    private static func pair(_ label: String, _ value: String, emphasize: Bool) -> NSAttributedString {
        let out = NSMutableAttributedString()
        out.append(attr(label.uppercased() + "   ", size: 9, weight: .bold, color: MycotoInk.mute))
        out.append(attr(value + "\n", size: emphasize ? 12 : 11, weight: emphasize ? .bold : .regular, color: emphasize ? MycotoInk.pink : MycotoInk.bone))
        return out
    }

    static func attr(
        _ text: String,
        size: CGFloat,
        weight: NSFont.Weight = .regular,
        color: NSColor
    ) -> NSAttributedString {
        let font = weight == .bold
            ? (NSFont(name: "Menlo-Bold", size: size) ?? NSFont.monospacedSystemFont(ofSize: size, weight: .bold))
            : (NSFont(name: "Menlo", size: size) ?? NSFont.monospacedSystemFont(ofSize: size, weight: weight))
        let para = NSMutableParagraphStyle()
        para.lineBreakMode = .byWordWrapping
        para.paragraphSpacing = 2
        return NSAttributedString(string: text, attributes: [
            .font: font,
            .foregroundColor: color,
            .paragraphStyle: para
        ])
    }
}
