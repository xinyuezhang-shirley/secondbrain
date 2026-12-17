import AppKit

enum ChatLane {
    case obstacles, track, about
}

final class ChatComposerView: NSTextView {
    var onSubmit: (() -> Void)?

    override func doCommand(by selector: Selector) {
        if selector == #selector(insertNewline(_:)) {
            if NSApp.currentEvent?.modifierFlags.contains(.shift) == true {
                super.doCommand(by: selector)
                return
            }
            onSubmit?()
            return
        }
        super.doCommand(by: selector)
    }
}

final class ChatMessageView: NSView {
    let speaker: ChatSpeaker
    let message: String
    private let nameLabel = NSTextField(labelWithString: "")
    private let bodyLabel = NSTextField(wrappingLabelWithString: "")
    override var isFlipped: Bool { true }

    private static let bodyFont = NSFont(name: "Menlo", size: 12)
        ?? NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)

    init(speaker: ChatSpeaker, message: String) {
        self.speaker = speaker
        self.message = message
        super.init(frame: .zero)
        wantsLayer = true
        layer?.backgroundColor = (speaker == .user ? MycotoInk.pink : MycotoInk.shelf).cgColor
        layer?.borderWidth = 1
        layer?.borderColor = MycotoInk.bone.withAlphaComponent(speaker == .user ? 0.35 : 0.22).cgColor
        layer?.cornerRadius = 0

        nameLabel.stringValue = speaker == .user ? "you" : "Mycoto"
        nameLabel.font = NSFont(name: "Menlo-Bold", size: 11)
            ?? NSFont.monospacedSystemFont(ofSize: 11, weight: .bold)
        nameLabel.textColor = speaker == .user ? MycotoInk.ink : MycotoInk.bone
        nameLabel.drawsBackground = false
        nameLabel.isBezeled = false

        bodyLabel.stringValue = message
        bodyLabel.font = Self.bodyFont
        bodyLabel.textColor = speaker == .user ? MycotoInk.ink : MycotoInk.bone
        bodyLabel.drawsBackground = false
        bodyLabel.isBezeled = false
        bodyLabel.maximumNumberOfLines = 0
        bodyLabel.lineBreakMode = .byWordWrapping
        bodyLabel.cell?.wraps = true
        bodyLabel.cell?.truncatesLastVisibleLine = false
        addSubview(nameLabel)
        addSubview(bodyLabel)
    }

    required init?(coder: NSCoder) { fatalError() }

    func heightNeeded(for width: CGFloat) -> CGFloat {
        let bodyWidth = max(40, width - 20)
        bodyLabel.preferredMaxLayoutWidth = bodyWidth
        let bounds = (message as NSString).boundingRect(
            with: NSSize(width: bodyWidth, height: .greatestFiniteMagnitude),
            options: [.usesLineFragmentOrigin, .usesFontLeading],
            attributes: [.font: Self.bodyFont]
        )
        return ceil(10 + 14 + 4 + bounds.height + 10)
    }

    override func layout() {
        super.layout()
        nameLabel.frame = NSRect(x: 10, y: 8, width: bounds.width - 20, height: 14)
        bodyLabel.preferredMaxLayoutWidth = bounds.width - 20
        bodyLabel.frame = NSRect(x: 10, y: 24, width: bounds.width - 20, height: max(16, bounds.height - 34))
    }
}

final class ChatTranscriptView: NSView {
    weak var transcriptScrollView: NSScrollView?
    private var messages: [ChatMessageView] = []
    override var isFlipped: Bool { true }

    func append(speaker: ChatSpeaker, text: String) {
        let message = ChatMessageView(speaker: speaker, message: text)
        messages.append(message)
        addSubview(message)
        relayoutAndScroll()
    }

    func removeLastThinkingMessage() {
        guard let last = messages.last,
              last.speaker == .mycoto,
              last.message == "…" else { return }
        messages.removeLast()
        last.removeFromSuperview()
        relayoutAndScroll()
    }

    func relayoutAndScroll() {
        let viewport = transcriptScrollView?.contentSize ?? NSSize(width: max(200, frame.width), height: 240)
        let width = max(200, viewport.width)
        let bubbleWidth = min(max(180, floor(width * 0.82)), width - 16)
        var y: CGFloat = 6
        for message in messages {
            let height = message.heightNeeded(for: bubbleWidth)
            let x: CGFloat = message.speaker == .user ? width - bubbleWidth - 6 : 6
            message.frame = NSRect(x: x, y: y, width: bubbleWidth, height: height)
            y += height + 8
        }
        frame = NSRect(x: 0, y: 0, width: width, height: max(viewport.height, y + 6))
        needsLayout = true
        DispatchQueue.main.async { [weak self] in
            guard let self, let scroll = self.transcriptScrollView else { return }
            let bottom = max(0, self.frame.height - scroll.contentSize.height)
            scroll.contentView.scroll(to: NSPoint(x: 0, y: bottom))
            scroll.reflectScrolledClipView(scroll.contentView)
        }
    }
}

final class PhoneChatView: NSView {
    static let phoneSize = NSSize(width: 268, height: 448)

    var onSend: ((String) -> Void)?
    var onClose: (() -> Void)?
    var onSettings: (() -> Void)?
    var onPickLane: ((ChatLane) -> Void)?
    var onChip: ((String, String) -> Void)?
    private var chipButtons: [NSButton] = []
    private var chipItems: [(id: String, label: String)] = []

    private let lanePrompt = NSTextField(labelWithString: "what do you want?")
    private let obstacleButton = NSButton(title: "talk things through", target: nil, action: nil)
    private let trackButton = NSButton(title: "track a hobby or task", target: nil, action: nil)
    private let aboutButton = NSButton(title: "ask about Mycoto's day", target: nil, action: nil)
    private var lanesVisible = true

    let transcript = ChatTranscriptView()
    private let scroll = NSScrollView()
    private let composerScroll = NSScrollView()
    private let composer = ChatComposerView()
    private let placeholder = NSTextField(labelWithString: "")
    private let nameLabel = NSTextField(labelWithString: "Mycoto")
    private let sendButton = NSButton(title: "send", target: nil, action: nil)
    private let closeButton = NSButton(title: "x", target: nil, action: nil)
    private let settingsButton = NSButton(title: "...", target: nil, action: nil)

    override var isFlipped: Bool { true }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.backgroundColor = NSColor.clear.cgColor

        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.scrollerStyle = .overlay
        scroll.drawsBackground = false
        scroll.borderType = .noBorder
        scroll.documentView = transcript
        transcript.transcriptScrollView = scroll
        addSubview(scroll)

        composer.isRichText = false
        composer.font = NSFont(name: "Menlo", size: 12) ?? NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)
        composer.textColor = MycotoInk.bone
        composer.insertionPointColor = MycotoInk.pink
        composer.backgroundColor = MycotoInk.navy
        composer.drawsBackground = true
        composer.isAutomaticQuoteSubstitutionEnabled = false
        composer.isAutomaticTextReplacementEnabled = false
        composer.isAutomaticDashSubstitutionEnabled = false
        composer.isHorizontallyResizable = false
        composer.isVerticallyResizable = true
        composer.textContainerInset = NSSize(width: 6, height: 6)
        composer.minSize = NSSize(width: 0, height: 62)
        composer.maxSize = NSSize(width: 1000, height: 400)
        composer.onSubmit = { [weak self] in self?.submit() }

        nameLabel.font = NSFont(name: "Menlo-Bold", size: 13) ?? NSFont.monospacedSystemFont(ofSize: 13, weight: .bold)
        nameLabel.textColor = MycotoInk.bone
        nameLabel.drawsBackground = false
        nameLabel.isBezeled = false
        nameLabel.alignment = .left
        addSubview(nameLabel)

        composerScroll.hasVerticalScroller = true
        composerScroll.autohidesScrollers = true
        composerScroll.scrollerStyle = .overlay
        composerScroll.drawsBackground = true
        composerScroll.backgroundColor = MycotoInk.navy
        composerScroll.borderType = .noBorder
        composerScroll.documentView = composer
        addSubview(composerScroll)

        placeholder.font = NSFont(name: "Menlo", size: 11) ?? NSFont.monospacedSystemFont(ofSize: 11, weight: .regular)
        placeholder.textColor = MycotoInk.mute
        placeholder.isBezeled = false
        placeholder.drawsBackground = false
        placeholder.stringValue = "type here…"
        addSubview(placeholder)

        styleChip(sendButton, title: "send")
        sendButton.target = self
        sendButton.action = #selector(submit)
        addSubview(sendButton)

        styleChip(closeButton, title: "x")
        closeButton.target = self
        closeButton.action = #selector(closeTapped)
        addSubview(closeButton)

        styleChip(settingsButton, title: "...")
        settingsButton.target = self
        settingsButton.action = #selector(settingsTapped)
        addSubview(settingsButton)

        lanePrompt.font = NSFont(name: "Menlo", size: 10) ?? NSFont.monospacedSystemFont(ofSize: 10, weight: .regular)
        lanePrompt.textColor = MycotoInk.mute
        lanePrompt.drawsBackground = false
        addSubview(lanePrompt)
        for (button, lane) in [
            (obstacleButton, ChatLane.obstacles),
            (trackButton, ChatLane.track),
            (aboutButton, ChatLane.about)
        ] {
            styleChip(button, title: button.title)
            button.tag = laneTag(lane)
            button.target = self
            button.action = #selector(laneTapped(_:))
            addSubview(button)
        }

        NotificationCenter.default.addObserver(
            self,
            selector: #selector(composerChanged),
            name: NSText.didChangeNotification,
            object: composer
        )
    }

    required init?(coder: NSCoder) { fatalError() }

    var composerEnabled: Bool {
        get { composer.isEditable }
        set {
            composer.isEditable = newValue
            composer.isSelectable = true
            sendButton.isEnabled = newValue
            refreshPlaceholder()
        }
    }

    func setPlaceholder(_ text: String) {
        placeholder.stringValue = text
        refreshPlaceholder()
    }

    func takeComposer() -> String {
        let text = composer.string.trimmingCharacters(in: .whitespacesAndNewlines)
        composer.string = ""
        refreshPlaceholder()
        return text
    }

    func focusComposer() {
        window?.makeFirstResponder(composer)
    }

    func showLanes(_ show: Bool) {
        lanesVisible = show
        lanePrompt.isHidden = !show
        obstacleButton.isHidden = !show
        trackButton.isHidden = !show
        aboutButton.isHidden = !show
        needsLayout = true
    }

    /// Quick-reply chips. Typing still works as a fallback.
    func showChips(_ chips: [(id: String, label: String)]) {
        chipButtons.forEach { $0.removeFromSuperview() }
        chipButtons = []
        chipItems = chips
        if !chips.isEmpty { showLanes(false) }
        for (i, chip) in chips.enumerated() {
            let button = NSButton(title: chip.label, target: self, action: #selector(chipTapped(_:)))
            styleChip(button, title: chip.label)
            button.tag = i
            addSubview(button)
            chipButtons.append(button)
        }
        needsLayout = true
    }

    func clearChips() { showChips([]) }

    @objc private func chipTapped(_ sender: NSButton) {
        guard sender.tag < chipItems.count else { return }
        let chip = chipItems[sender.tag]
        onChip?(chip.id, chip.label)
    }

    private func layoutChips() -> CGFloat {
        guard !chipButtons.isEmpty else { return 0 }
        let maxW = bounds.width - 24
        var rows: [[(NSButton, CGFloat)]] = [[]]
        var rowW: CGFloat = 0
        for button in chipButtons {
            let w = min(maxW, ceil((button.title as NSString).size(withAttributes: [.font: button.font!]).width) + 18)
            if rowW + w > maxW, !(rows.last?.isEmpty ?? true) {
                rows.append([])
                rowW = 0
            }
            rows[rows.count - 1].append((button, w))
            rowW += w + 6
        }
        let rowH: CGFloat = 24
        let height = CGFloat(rows.count) * (rowH + 6) + 8
        var y = bounds.height - 90 - height + 4
        for row in rows {
            var x: CGFloat = 12
            for (button, w) in row {
                button.frame = NSRect(x: x, y: y, width: w, height: rowH)
                x += w + 6
            }
            y += rowH + 6
        }
        return height
    }

    func greetIfNeeded(_ text: String) {
        if transcript.subviews.isEmpty {
            transcript.append(speaker: .mycoto, text: text)
        }
    }

    override func draw(_ dirtyRect: NSRect) {
        super.draw(dirtyRect)
        NSGraphicsContext.current?.shouldAntialias = false
        MycotoInk.navy.setFill()
        NSBezierPath(rect: bounds).fill()
        MycotoInk.shelf.setStroke()
        let outer = NSBezierPath(rect: bounds.insetBy(dx: 0.5, dy: 0.5))
        outer.lineWidth = 2
        outer.stroke()
        MycotoInk.pink.setFill()
        NSBezierPath(rect: NSRect(x: bounds.midX - 18, y: 7, width: 36, height: 3)).fill()
        MycotoInk.screen.setFill()
        NSBezierPath(rect: NSRect(x: 8, y: 36, width: bounds.width - 16, height: bounds.height - 132)).fill()
        MycotoInk.shelf.setFill()
        NSBezierPath(rect: NSRect(x: 8, y: bounds.height - 90, width: bounds.width - 16, height: 1)).fill()
    }

    override func layout() {
        super.layout()
        nameLabel.frame = NSRect(x: 14, y: 14, width: 140, height: 18)
        closeButton.frame = NSRect(x: bounds.width - 36, y: 14, width: 22, height: 18)
        settingsButton.frame = NSRect(x: bounds.width - 62, y: 14, width: 24, height: 18)
        let chipH = layoutChips()
        let laneH: CGFloat = lanesVisible ? 118 : chipH
        scroll.frame = NSRect(x: 10, y: 38, width: bounds.width - 20, height: bounds.height - 136 - laneH)
        if lanesVisible {
            let top = bounds.height - 84 - 114
            lanePrompt.frame = NSRect(x: 14, y: top, width: bounds.width - 28, height: 14)
            obstacleButton.frame = NSRect(x: 12, y: top + 18, width: bounds.width - 24, height: 28)
            trackButton.frame = NSRect(x: 12, y: top + 50, width: bounds.width - 24, height: 28)
            aboutButton.frame = NSRect(x: 12, y: top + 82, width: bounds.width - 24, height: 28)
        }
        composerScroll.frame = NSRect(x: 10, y: bounds.height - 84, width: bounds.width - 78, height: 62)
        composer.frame = NSRect(x: 0, y: 0, width: composerScroll.contentSize.width, height: 62)
        composer.textContainer?.containerSize = NSSize(width: composerScroll.contentSize.width, height: 400)
        composer.textContainer?.widthTracksTextView = true
        placeholder.frame = NSRect(x: 16, y: bounds.height - 78, width: bounds.width - 96, height: 16)
        sendButton.frame = NSRect(x: bounds.width - 64, y: bounds.height - 50, width: 52, height: 22)
        transcript.relayoutAndScroll()
    }

    @objc private func submit() {
        let text = takeComposer()
        guard !text.isEmpty else { return }
        onSend?(text)
    }

    @objc private func closeTapped() { onClose?() }
    @objc private func settingsTapped() { onSettings?() }

    @objc private func laneTapped(_ sender: NSButton) {
        guard let lane = laneFromTag(sender.tag) else { return }
        showLanes(false)
        onPickLane?(lane)
    }

    private func laneTag(_ lane: ChatLane) -> Int {
        switch lane {
        case .obstacles: return 1
        case .track: return 2
        case .about: return 3
        }
    }

    private func laneFromTag(_ tag: Int) -> ChatLane? {
        switch tag {
        case 1: return .obstacles
        case 2: return .track
        case 3: return .about
        default: return nil
        }
    }

    @objc private func composerChanged() {
        refreshPlaceholder()
    }

    private func refreshPlaceholder() {
        placeholder.isHidden = !composer.string.isEmpty || !composer.isEditable
    }

    private func styleChip(_ button: NSButton, title: String) {
        button.title = title
        button.isBordered = false
        button.font = NSFont(name: "Menlo-Bold", size: 10) ?? NSFont.monospacedSystemFont(ofSize: 10, weight: .bold)
        button.contentTintColor = MycotoInk.bone
        button.wantsLayer = true
        button.layer?.backgroundColor = MycotoInk.screen.cgColor
        button.layer?.borderWidth = 1
        button.layer?.borderColor = MycotoInk.pink.cgColor
        button.layer?.cornerRadius = 0
    }
}
