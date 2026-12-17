import AppKit

/// A button that runs a closure.
final class ClosureButton: NSButton {
    var onClick: (() -> Void)?

    convenience init(title: String, onClick: @escaping () -> Void) {
        self.init(frame: .zero)
        self.title = title
        self.onClick = onClick
        target = self
        action = #selector(fire)
    }

    @objc private func fire() { onClick?() }
}

/// A clickable box (cards, sticky notes, keepsake tiles).
final class TapView: NSView {
    var onClick: (() -> Void)?
    override var isFlipped: Bool { true }
    override func mouseUp(with event: NSEvent) {
        if bounds.contains(convert(event.locationInWindow, from: nil)) { onClick?() }
    }
    override func resetCursorRects() {
        if onClick != nil { addCursorRect(bounds, cursor: .pointingHand) }
    }
}

final class FlippedView: NSView {
    override var isFlipped: Bool { true }
}

private final class SubmitField: NSTextField {
    var onSubmit: ((String) -> Void)?
}

/// A room-styled panel whose body is rebuilt from a closure, so it always shows current data.
final class CardPanel: NSObject, NSTextFieldDelegate {
    private let window: RoomKeyPanel
    private let chrome = NSView()
    private let titleLabel = NSTextField(labelWithString: "")
    private let hintLabel = NSTextField(wrappingLabelWithString: "")
    private let closeButton = NSButton(title: "×", target: nil, action: nil)
    private let backButton = ClosureButton(title: "‹ back", onClick: {})
    private let scroll = NSScrollView()
    private let doc = FlippedView()
    private var build: ((CardBuilder) -> Void)?
    private var pinned = false
    private var size = NSSize(width: 400, height: 520)
    private(set) var isVisible = false
    var onBack: (() -> Void)? { didSet { layoutChrome() } }

    override init() {
        window = RoomKeyPanel(
            contentRect: NSRect(origin: .zero, size: size),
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
        window.minSize = NSSize(width: 320, height: 260)
        window.maxSize = NSSize(width: 760, height: 960)

        chrome.wantsLayer = true
        chrome.layer?.backgroundColor = NSColor(calibratedRed: 0.10, green: 0.10, blue: 0.14, alpha: 0.97).cgColor
        chrome.layer?.cornerRadius = 8
        chrome.layer?.borderWidth = 1
        chrome.layer?.borderColor = NSColor(calibratedWhite: 1, alpha: 0.14).cgColor
        window.contentView = chrome

        titleLabel.font = Ink.bold(14)
        titleLabel.textColor = MycotoInk.bone
        chrome.addSubview(titleLabel)
        hintLabel.font = Ink.regular(10)
        hintLabel.textColor = MycotoInk.mute
        hintLabel.maximumNumberOfLines = 2
        chrome.addSubview(hintLabel)

        closeButton.isBordered = false
        closeButton.font = NSFont.systemFont(ofSize: 18, weight: .medium)
        closeButton.contentTintColor = NSColor(calibratedWhite: 0.85, alpha: 1)
        closeButton.target = self
        closeButton.action = #selector(hide)
        chrome.addSubview(closeButton)

        backButton.isBordered = false
        backButton.font = Ink.bold(11)
        backButton.contentTintColor = MycotoInk.pink
        backButton.onClick = { [weak self] in self?.onBack?() }
        chrome.addSubview(backButton)

        scroll.drawsBackground = false
        scroll.borderType = .noBorder
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.scrollerStyle = .overlay
        scroll.documentView = doc
        chrome.addSubview(scroll)

        NotificationCenter.default.addObserver(self, selector: #selector(moved), name: NSWindow.didMoveNotification, object: window)
        NotificationCenter.default.addObserver(self, selector: #selector(resized), name: NSWindow.didResizeNotification, object: window)
    }

    func show(title: String, hint: String, relativeTo room: NSWindow, size: NSSize? = nil, build: @escaping (CardBuilder) -> Void) {
        titleLabel.stringValue = title
        hintLabel.stringValue = hint
        self.build = build
        if let size { self.size = size }
        if !isVisible {
            pinned = false
            window.setFrame(NSRect(origin: window.frame.origin, size: self.size), display: false)
            position(relativeTo: room)
        }
        layoutChrome()
        rebuild(keepScroll: false)
        window.orderFrontRegardless()
        isVisible = true
    }

    /// Re-run the builder with current data.
    func rebuild(keepScroll: Bool = true) {
        let offset = scroll.contentView.bounds.origin
        doc.subviews.forEach { $0.removeFromSuperview() }
        let width = max(200, scroll.contentSize.width)
        let builder = CardBuilder(view: doc, width: width, panel: self)
        build?(builder)
        doc.frame = NSRect(x: 0, y: 0, width: width, height: max(scroll.contentSize.height, builder.y + 16))
        if keepScroll {
            scroll.contentView.scroll(to: offset)
            scroll.reflectScrolledClipView(scroll.contentView)
        } else {
            scroll.contentView.scroll(to: .zero)
        }
    }

    /// For debug snapshots.
    var snapshotView: NSView? { window.contentView }

    func focus(_ view: NSView) { window.makeKeyAndOrderFront(nil); window.makeFirstResponder(view) }

    @objc func hide() {
        window.orderOut(nil)
        isVisible = false
        pinned = false
    }

    func reposition(relativeTo room: NSWindow) {
        guard isVisible, !pinned else { return }
        position(relativeTo: room)
    }

    @objc private func moved() { if isVisible { pinned = true } }
    @objc private func resized() {
        guard isVisible else { return }
        pinned = true
        layoutChrome()
        rebuild()
    }

    private func layoutChrome() {
        let w = window.frame.width, h = window.frame.height
        chrome.frame = NSRect(x: 0, y: 0, width: w, height: h)
        let backW: CGFloat = onBack == nil ? 0 : 64
        backButton.isHidden = onBack == nil
        backButton.frame = NSRect(x: 10, y: h - 36, width: 60, height: 22)
        titleLabel.frame = NSRect(x: 16 + backW, y: h - 34, width: w - 60 - backW, height: 20)
        hintLabel.frame = NSRect(x: 16, y: h - 60, width: w - 32, height: 24)
        closeButton.frame = NSRect(x: w - 36, y: h - 36, width: 28, height: 24)
        scroll.frame = NSRect(x: 12, y: 10, width: w - 24, height: max(80, h - 72))
    }

    private func position(relativeTo room: NSWindow) {
        let gap: CGFloat = 12
        let s = window.frame.size
        var origin = NSPoint(x: room.frame.minX - s.width - gap, y: room.frame.maxY - s.height)
        if let area = room.screen?.visibleFrame {
            if origin.x < area.minX { origin.x = min(room.frame.maxX + gap, area.maxX - s.width) }
            origin.y = min(max(origin.y, area.minY), area.maxY - s.height)
        }
        window.setFrameOrigin(origin)
    }

    fileprivate func submitField(_ field: SubmitField) {
        let text = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        field.onSubmit?(text)
    }

    func controlTextDidEndEditing(_ obj: Notification) {
        guard let field = obj.object as? SubmitField,
              (obj.userInfo?["NSTextMovement"] as? Int) == NSReturnTextMovement else { return }
        submitField(field)
    }
}

enum Ink {
    static func regular(_ size: CGFloat) -> NSFont {
        NSFont(name: "Menlo", size: size) ?? .monospacedSystemFont(ofSize: size, weight: .regular)
    }
    static func bold(_ size: CGFloat) -> NSFont {
        NSFont(name: "Menlo-Bold", size: size) ?? .monospacedSystemFont(ofSize: size, weight: .bold)
    }
    static let note = NSColor(calibratedRed: 0.97, green: 0.88, blue: 0.86, alpha: 1)
    static let noteEdge = NSColor(calibratedRed: 0.79, green: 0.62, blue: 0.64, alpha: 1)
    static let card = NSColor(calibratedRed: 0.15, green: 0.16, blue: 0.23, alpha: 1)
    static let gray = NSColor(calibratedRed: 0.36, green: 0.38, blue: 0.46, alpha: 1)
}

/// Lays out rows top to bottom in a flipped view.
final class CardBuilder {
    let view: NSView
    let width: CGFloat
    private weak var panel: CardPanel?
    private(set) var y: CGFloat = 4
    private let pad: CGFloat = 4

    init(view: NSView, width: CGFloat, panel: CardPanel) {
        self.view = view
        self.width = width
        self.panel = panel
    }

    func space(_ h: CGFloat = 10) { y += h }

    func section(_ title: String) {
        space(6)
        let label = makeLabel(title.uppercased(), font: Ink.bold(10), color: MycotoInk.pink)
        place(label, height: 14)
        space(4)
    }

    @discardableResult
    func text(_ s: String, size: CGFloat = 12, bold: Bool = false, color: NSColor = MycotoInk.bone) -> NSTextField {
        let label = makeLabel(s, font: bold ? Ink.bold(size) : Ink.regular(size), color: color)
        place(label, height: height(of: s, font: label.font!, width: width - pad * 2))
        space(3)
        return label
    }

    func mute(_ s: String) { text(s, size: 11, color: MycotoInk.mute) }

    /// Wrapping row of chip buttons.
    func chips(_ items: [(String, () -> Void)], primary: Bool = false) {
        var x = pad
        var rowY = y
        let h: CGFloat = 24
        for (title, action) in items {
            let button = ClosureButton(title: title, onClick: action)
            style(button, primary: primary)
            let w = min(width - pad * 2, ceil((title as NSString).size(withAttributes: [.font: Ink.bold(11)]).width) + 22)
            if x + w > width - pad, x > pad {
                x = pad
                rowY += h + 6
            }
            button.frame = NSRect(x: x, y: rowY, width: w, height: h)
            view.addSubview(button)
            x += w + 6
        }
        y = rowY + h + 8
    }

    /// Sticky notes: up to three across, plus optional empty slot.
    func notes(_ items: [(title: String, sub: String, action: () -> Void)], addSlot: (() -> Void)?) {
        let count = 3
        let gap: CGFloat = 8
        let w = floor((width - pad * 2 - gap * CGFloat(count - 1)) / CGFloat(count))
        let h: CGFloat = 78
        var x = pad
        for item in items.prefix(count) {
            let note = TapView(frame: NSRect(x: x, y: y, width: w, height: h))
            note.wantsLayer = true
            note.layer?.backgroundColor = Ink.note.cgColor
            note.layer?.borderColor = Ink.noteEdge.cgColor
            note.layer?.borderWidth = 1
            note.onClick = item.action
            let t = makeLabel(item.title, font: Ink.bold(11), color: MycotoInk.ink)
            t.maximumNumberOfLines = 3
            t.frame = NSRect(x: 7, y: 8, width: w - 14, height: 44)
            note.addSubview(t)
            let s = makeLabel(item.sub, font: Ink.regular(10), color: MycotoInk.ink.withAlphaComponent(0.7))
            s.frame = NSRect(x: 7, y: h - 20, width: w - 14, height: 14)
            note.addSubview(s)
            view.addSubview(note)
            x += w + gap
        }
        if items.count < count, let addSlot {
            let slot = TapView(frame: NSRect(x: x, y: y, width: w, height: h))
            slot.wantsLayer = true
            slot.layer?.borderColor = Ink.noteEdge.withAlphaComponent(0.6).cgColor
            slot.layer?.borderWidth = 1
            slot.onClick = addSlot
            let plus = makeLabel("+ add a\ntiny step", font: Ink.bold(11), color: MycotoInk.pink)
            plus.alignment = .center
            plus.frame = NSRect(x: 4, y: h / 2 - 16, width: w - 8, height: 32)
            slot.addSubview(plus)
            view.addSubview(slot)
        }
        y += h + 10
    }

    /// A clickable card with a title, lines, and an optional checkpoint path.
    func card(title: String, lines: [String], path: [Bool?]? = nil, action: (() -> Void)?) {
        let innerW = width - pad * 2
        var h: CGFloat = 12 + 18
        let lineFont = Ink.regular(11)
        let lineHeights = lines.map { height(of: $0, font: lineFont, width: innerW - 24) }
        h += lineHeights.reduce(0, +) + CGFloat(lines.count) * 2
        if path != nil { h += 20 }
        h += 10
        let box = TapView(frame: NSRect(x: pad, y: y, width: innerW, height: h))
        box.wantsLayer = true
        box.layer?.backgroundColor = Ink.card.cgColor
        box.layer?.borderColor = MycotoInk.shelf.withAlphaComponent(0.5).cgColor
        box.layer?.borderWidth = 1
        box.onClick = action
        let t = makeLabel(title, font: Ink.bold(13), color: MycotoInk.bone)
        t.frame = NSRect(x: 12, y: 10, width: innerW - 40, height: 18)
        box.addSubview(t)
        if action != nil {
            let chevron = makeLabel("›", font: Ink.bold(16), color: MycotoInk.mute)
            chevron.frame = NSRect(x: innerW - 22, y: 8, width: 14, height: 20)
            box.addSubview(chevron)
        }
        var ly: CGFloat = 32
        for (i, line) in lines.enumerated() {
            let l = makeLabel(line, font: lineFont, color: i == 0 ? MycotoInk.bone : MycotoInk.mute)
            l.frame = NSRect(x: 12, y: ly, width: innerW - 24, height: lineHeights[i])
            box.addSubview(l)
            ly += lineHeights[i] + 2
        }
        if let path {
            let dots = PathView(frame: NSRect(x: 12, y: ly + 4, width: innerW - 24, height: 12))
            dots.states = path
            box.addSubview(dots)
        }
        view.addSubview(box)
        y += h + 8
    }

    /// Checkpoint trail: done (filled), current (outlined, "Next milestone"), upcoming (gray).
    func trail(_ checkpoints: [LoopCheckpoint], stepUnderCurrent: String?) {
        let current = checkpoints.firstIndex { $0.doneAt == nil }
        for (i, cp) in checkpoints.enumerated() {
            let state: Bool? = cp.doneAt != nil ? true : (i == current ? false : nil)
            let dot = PathView(frame: NSRect(x: pad + 2, y: y + 2, width: 14, height: 12))
            dot.states = [state]
            view.addSubview(dot)
            let color: NSColor = state == nil ? Ink.gray : MycotoInk.bone
            let label = makeLabel(cp.title, font: state == false ? Ink.bold(12) : Ink.regular(12), color: color)
            let h = height(of: cp.title, font: label.font!, width: width - 40)
            label.frame = NSRect(x: pad + 24, y: y, width: width - 40, height: h)
            view.addSubview(label)
            y += h + 2
            if state == false {
                let tag = makeLabel("next milestone", font: Ink.bold(9), color: MycotoInk.pink)
                tag.frame = NSRect(x: pad + 24, y: y, width: 200, height: 12)
                view.addSubview(tag)
                y += 14
                if let step = stepUnderCurrent {
                    let s = makeLabel("this week: \(step)", font: Ink.regular(11), color: Ink.note)
                    let sh = height(of: s.stringValue, font: s.font!, width: width - 40)
                    s.frame = NSRect(x: pad + 24, y: y, width: width - 40, height: sh)
                    view.addSubview(s)
                    y += sh + 2
                }
            }
            y += 6
        }
    }

    /// Image / note tiles, three across.
    func tiles(_ items: [(image: NSImage?, text: String, tag: String, action: () -> Void)]) {
        let cols = 3
        let gap: CGFloat = 8
        let w = floor((width - pad * 2 - gap * CGFloat(cols - 1)) / CGFloat(cols))
        let h = w + 34
        for (i, item) in items.enumerated() {
            let col = i % cols
            let row = i / cols
            let tile = TapView(frame: NSRect(x: pad + CGFloat(col) * (w + gap), y: y + CGFloat(row) * (h + gap), width: w, height: h))
            tile.wantsLayer = true
            tile.layer?.backgroundColor = Ink.card.cgColor
            tile.layer?.borderColor = MycotoInk.shelf.withAlphaComponent(0.5).cgColor
            tile.layer?.borderWidth = 1
            tile.onClick = item.action
            if let image = item.image {
                let iv = NSImageView(frame: NSRect(x: 4, y: 4, width: w - 8, height: w - 8))
                iv.image = image
                iv.imageScaling = .scaleProportionallyUpOrDown
                tile.addSubview(iv)
            } else {
                let note = makeLabel(item.text, font: Ink.regular(10), color: MycotoInk.ink)
                note.maximumNumberOfLines = 6
                note.wantsLayer = true
                note.drawsBackground = true
                note.backgroundColor = Ink.note
                note.frame = NSRect(x: 4, y: 4, width: w - 8, height: w - 8)
                tile.addSubview(note)
            }
            let cap = makeLabel(item.image == nil ? item.tag : (item.text.isEmpty ? item.tag : item.text), font: Ink.regular(10), color: MycotoInk.bone)
            cap.maximumNumberOfLines = 1
            cap.lineBreakMode = .byTruncatingTail
            cap.frame = NSRect(x: 6, y: w, width: w - 12, height: 14)
            tile.addSubview(cap)
            let tagLabel = makeLabel(item.image == nil ? "" : item.tag, font: Ink.regular(9), color: MycotoInk.mute)
            tagLabel.frame = NSRect(x: 6, y: w + 15, width: w - 12, height: 12)
            tile.addSubview(tagLabel)
            view.addSubview(tile)
        }
        let rows = (items.count + cols - 1) / cols
        y += CGFloat(rows) * (h + gap) + 4
    }

    func image(_ image: NSImage, maxHeight: CGFloat = 320) {
        let ratio = image.size.width > 0 ? image.size.height / image.size.width : 1
        let w = width - pad * 2
        let h = min(maxHeight, w * ratio)
        let iv = NSImageView(frame: NSRect(x: pad, y: y, width: w, height: h))
        iv.image = image
        iv.imageScaling = .scaleProportionallyUpOrDown
        view.addSubview(iv)
        y += h + 8
    }

    /// One-line input. Return or the button submits.
    @discardableResult
    func field(_ placeholder: String, value: String = "", button: String = "add", onSubmit: @escaping (String) -> Void) -> NSTextField {
        let field = SubmitField(frame: NSRect(x: pad, y: y, width: width - pad * 2 - 64, height: 24))
        field.placeholderString = placeholder
        field.stringValue = value
        field.font = Ink.regular(12)
        field.onSubmit = onSubmit
        field.delegate = panel
        view.addSubview(field)
        let go = ClosureButton(title: button) { [weak field, weak panel] in
            guard let field, let panel else { return }
            panel.submitField(field)
        }
        style(go, primary: true)
        go.frame = NSRect(x: width - pad - 58, y: y, width: 58, height: 24)
        view.addSubview(go)
        y += 32
        return field
    }

    /// Embed a custom view at full width.
    func custom(_ v: NSView, height: CGFloat) {
        v.frame = NSRect(x: pad, y: y, width: width - pad * 2, height: height)
        view.addSubview(v)
        y += height + 6
    }

    var innerWidth: CGFloat { width - pad * 2 }

    func divider() {
        let line = NSView(frame: NSRect(x: pad, y: y + 4, width: width - pad * 2, height: 1))
        line.wantsLayer = true
        line.layer?.backgroundColor = MycotoInk.shelf.withAlphaComponent(0.35).cgColor
        view.addSubview(line)
        y += 12
    }

    // MARK: - Helpers

    private func place(_ v: NSView, height: CGFloat) {
        v.frame = NSRect(x: pad, y: y, width: width - pad * 2, height: height)
        view.addSubview(v)
        y += height
    }

    private func makeLabel(_ s: String, font: NSFont, color: NSColor) -> NSTextField {
        let label = NSTextField(wrappingLabelWithString: s)
        label.font = font
        label.textColor = color
        label.drawsBackground = false
        label.isBezeled = false
        label.isEditable = false
        label.isSelectable = false
        return label
    }

    private func height(of s: String, font: NSFont, width: CGFloat) -> CGFloat {
        let rect = (s as NSString).boundingRect(
            with: NSSize(width: max(40, width - 4), height: .greatestFiniteMagnitude),
            options: [.usesLineFragmentOrigin, .usesFontLeading],
            attributes: [.font: font]
        )
        return ceil(rect.height) + 3
    }

    private func style(_ b: NSButton, primary: Bool) {
        b.isBordered = false
        b.font = Ink.bold(11)
        b.contentTintColor = primary ? MycotoInk.ink : MycotoInk.bone
        b.wantsLayer = true
        b.layer?.backgroundColor = (primary ? MycotoInk.pink : MycotoInk.screen).cgColor
        b.layer?.borderWidth = 1
        b.layer?.borderColor = MycotoInk.pink.cgColor
    }
}

/// Small checkpoint dots: true = done (filled), false = current (outlined), nil = upcoming (gray).
final class PathView: NSView {
    var states: [Bool?] = [] { didSet { needsDisplay = true } }
    override var isFlipped: Bool { true }
    override func draw(_ dirtyRect: NSRect) {
        let d: CGFloat = 10
        var x: CGFloat = 1
        for (i, state) in states.enumerated() {
            let r = NSRect(x: x, y: 1, width: d, height: d)
            let path = NSBezierPath(ovalIn: r)
            switch state {
            case .some(true): MycotoInk.pink.setFill(); path.fill()
            case .some(false): MycotoInk.pink.setStroke(); path.lineWidth = 1.5; path.stroke()
            case .none: Ink.gray.setFill(); path.fill()
            }
            if i < states.count - 1 {
                Ink.gray.setFill()
                NSBezierPath(rect: NSRect(x: x + d + 2, y: 5.5, width: 8, height: 1)).fill()
            }
            x += d + 12
        }
    }
}
