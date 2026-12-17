import AppKit
import IOKit.ps
import Security

private let askShirleyBaseURL = "https://portfolio-view-counter.xinyuezhang-shirley.workers.dev"

enum PetCredentialStore {
    private static let service = "com.shirley.lumipet.ask-shirley"
    private static let account = "device-token"

    static func save(_ token: String) -> Bool {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: account]
        SecItemDelete(query as CFDictionary)
        var item = query
        item[kSecValueData as String] = Data(token.utf8)
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    static func load() -> String? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: account,
                                    kSecReturnData as String: true,
                                    kSecMatchLimit as String: kSecMatchLimitOne]
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
}

final class AskShirleyClient {
    struct Notice: Decodable { let id: String; let title: String; let body: String; let source: String }
    private(set) var history: [[String: String]] = AskShirleyClient.loadHistory()
    private var conversationId: String? {
        get { UserDefaults.standard.string(forKey: "askMycotoConversationId") }
        set { UserDefaults.standard.set(newValue, forKey: "askMycotoConversationId") }
    }

    private func request(path: String, method: String = "GET", body: Data? = nil) -> URLRequest? {
        guard let url = URL(string: askShirleyBaseURL + path), let token = PetCredentialStore.load() else { return nil }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.httpBody = body
        request.timeoutInterval = 45
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("desktop-pet", forHTTPHeaderField: "X-Client-Device")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        return request
    }

    func lastMycotoLine() -> String? {
        history.last(where: { $0["role"] == "assistant" })?["content"]
    }

    func ask(_ message: String, lane: ChatLane = .obstacles, completion: @escaping (Result<String, Error>) -> Void) {
        let system = MycotoVoice.system(lane: lane)
        // Older workers ignore "system"; the primer keeps her voice there too (trimmed to fit).
        let primer: [[String: String]] = [
            ["role": "user", "content": MycotoVoice.primer(lane: lane)],
            ["role": "assistant", "content": "okay. I'm Mycoto. I'm here."]
        ]
        let agreed = lane == .obstacles && KeepBook.isAgreement(message)
        let outgoing: String
        if agreed, let last = lastMycotoLine() {
            outgoing = MycotoVoice.wrapAgreement(message, lastGuess: last)
        } else {
            outgoing = MycotoVoice.wrap(message, lane: lane)
        }
        var payload: [String: Any] = [
            "message": outgoing,
            "history": primer + history,
            "persona": "mycoto",
            "system": system,
            "tier": "strong"
        ]
        if let conversationId { payload["conversationId"] = conversationId }
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let request = request(path: "/api/ask-shirley", method: "POST", body: data) else {
            completion(.failure(NSError(domain: "Mycoto", code: 401, userInfo: [NSLocalizedDescriptionKey: "Connect Mycoto in settings first."])))
            return
        }
        URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            if let error { DispatchQueue.main.async { completion(.failure(error)) }; return }
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode), let data,
                  let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let answer = object["answer"] as? String else {
                DispatchQueue.main.async { completion(.failure(NSError(domain: "Mycoto", code: 500, userInfo: [NSLocalizedDescriptionKey: "Mycoto could not answer."]))) }
                return
            }
            self?.conversationId = object["conversationId"] as? String
            self?.history.append(["role": "user", "content": message])
            self?.history.append(["role": "assistant", "content": answer])
            if let count = self?.history.count, count > 24 { self?.history.removeFirst(count - 24) }
            self?.saveHistory()
            DispatchQueue.main.async { completion(.success(answer)) }
        }.resume()
    }

    func unreadNotifications(completion: @escaping ([Notice]) -> Void) {
        guard let request = request(path: "/api/assistant/notifications?status=unread") else { return }
        URLSession.shared.dataTask(with: request) { data, response, _ in
            guard let http = response as? HTTPURLResponse, http.statusCode == 200, let data,
                  let root = try? JSONDecoder().decode([String: [Notice]].self, from: data) else { return }
            DispatchQueue.main.async { completion(root["notifications"] ?? []) }
        }.resume()
    }

    func markRead(_ id: String) {
        let data = try? JSONSerialization.data(withJSONObject: ["status": "read"])
        guard let request = request(path: "/api/assistant/notifications/\(id)", method: "PATCH", body: data) else { return }
        URLSession.shared.dataTask(with: request).resume()
    }

    private static func loadHistory() -> [[String: String]] {
        guard let data = try? Data(contentsOf: MycotoPaths.chatHistory),
              let turns = try? JSONDecoder().decode([[String: String]].self, from: data) else { return [] }
        return Array(turns.suffix(24))
    }

    private func saveHistory() {
        if let data = try? JSONEncoder().encode(history) {
            try? data.write(to: MycotoPaths.chatHistory, options: .atomic)
        }
    }

    /// One-shot ask that does not mix into the chat transcript or conversation id.
    func whisper(_ message: String, completion: @escaping (Result<String, Error>) -> Void) {
        let payload: [String: Any] = [
            "message": message,
            "history": [],
            "persona": "mycoto",
            "system": MycotoCharacter.bible,
            "tier": "cheap"
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let request = request(path: "/api/ask-shirley", method: "POST", body: data) else {
            completion(.failure(NSError(domain: "Mycoto", code: 401, userInfo: [NSLocalizedDescriptionKey: "Connect Mycoto in settings first."])))
            return
        }
        URLSession.shared.dataTask(with: request) { data, response, error in
            if let error { DispatchQueue.main.async { completion(.failure(error)) }; return }
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode), let data,
                  let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let answer = object["answer"] as? String else {
                DispatchQueue.main.async { completion(.failure(NSError(domain: "Mycoto", code: 500, userInfo: [NSLocalizedDescriptionKey: "Mycoto could not answer."]))) }
                return
            }
            DispatchQueue.main.async { completion(.success(answer)) }
        }.resume()
    }
}

enum Direction: CaseIterable {
    case front, right, left, back

    var assetName: String {
        switch self { case .front: return "front"; case .right: return "right"; case .left: return "left"; case .back: return "back" }
    }
}

enum PetMode: String {
    case random = "Random Walk"
    case follow = "Follow Mouse"
    case bottom = "Bottom Walk"
    case work = "Work Mode"
    case focus = "Focus Mode"
    case paused = "Stay Here"
    case sleep = "Sleep"
}

enum Reaction: String, CaseIterable {
    case click, drag, focus, work, sleep, notify
}

enum PomodoroPhase {
    case focus, breakTime
}

final class SpriteStore {
    private(set) var frames: [Direction: [NSImage]] = [:]
    private(set) var reactions: [Reaction: [NSImage]] = [:]
    private(set) var anims: [String: [NSImage]] = [:]
    private(set) var animFps: [String: Double] = [:]
    private(set) var animLoop: [String: Bool] = [:]
    private(set) var animCycle: [String: [Int]] = [:]
    private(set) var emotes: [String: NSImage] = [:]
    private(set) var extras: [String: NSImage] = [:]
    private(set) var standHeight: CGFloat = 232

    private static let aliases: [String: String] = [
        "doze_desk": "type_back",
        "make_bed": "tidy",
        "idle_back": "window_gaze"
    ]

    init() {
        for direction in Direction.allCases {
            frames[direction] = (1...3).compactMap { frame in
                guard let url = Bundle.main.url(forResource: "\(direction.assetName)_\(frame)", withExtension: "png", subdirectory: "frames") else { return nil }
                return NSImage(contentsOf: url)
            }
        }
        for reaction in Reaction.allCases {
            reactions[reaction] = (1...3).compactMap { frame in
                guard let url = Bundle.main.url(
                    forResource: "\(reaction.rawValue)_\(frame)",
                    withExtension: "png",
                    subdirectory: "reactions"
                ) else { return nil }
                return NSImage(contentsOf: url)
            }
        }
        loadAnims()
        if let urls = Bundle.main.urls(forResourcesWithExtension: "png", subdirectory: "room/sprites") {
            for url in urls {
                let name = url.deletingPathExtension().lastPathComponent
                guard let image = NSImage(contentsOf: url) else { continue }
                if name.hasPrefix("emote_") {
                    emotes[String(name.dropFirst(6))] = image
                } else if name.hasPrefix("room_") {
                    extras[name] = image
                }
            }
        }
        if let idle = anims["idle_front"]?.first {
            standHeight = max(opaqueHeight(idle), 200)
        }
    }

    func hasAnim(_ name: String?) -> Bool {
        guard let resolved = resolve(name) else { return false }
        return anims[resolved]?.isEmpty == false
    }

    func clip(_ name: String?, started: Date? = nil, now: Date = Date()) -> NSImage? {
        guard let resolved = resolve(name), let frames = anims[resolved], !frames.isEmpty else { return nil }
        let fps = animFps[resolved] ?? 6
        let loop = animLoop[resolved] ?? true
        if loop || started == nil {
            if let cycle = animCycle[resolved], !cycle.isEmpty {
                let step = Int(now.timeIntervalSinceReferenceDate * fps) % cycle.count
                let idx = ((cycle[step] % frames.count) + frames.count) % frames.count
                return frames[idx]
            }
            let i = Int(now.timeIntervalSinceReferenceDate * fps) % frames.count
            return frames[i]
        }
        let i = min(frames.count - 1, max(0, Int(now.timeIntervalSince(started!) * fps)))
        return frames[i]
    }

    static func emote(for name: String?) -> String? {
        switch name {
        case "sleep_bed", "sleep_turn", "get_in_bed": return "zzz"
        case "music": return "note"
        case "think": return "think"
        case "water_plant": return "droplet"
        case "happy", "wave": return "heart"
        case "flustered": return "sweat"
        case "check_mail": return "bang"
        case "tea": return "steam"
        case "stretch": return "bulb"
        default: return nil
        }
    }

    private func resolve(_ name: String?) -> String? {
        guard let name else { return nil }
        return Self.aliases[name] ?? name
    }

    private func loadAnims() {
        let names = [
            "sit_down", "stand_up", "type_back", "sleep_bed", "sleep_turn", "get_in_bed",
            "water_plant", "music", "curtains", "stretch", "read_stand", "read_bed",
            "tea", "window_gaze", "check_mail", "journal", "wave", "happy", "flustered",
            "think", "sketch", "tidy", "sit_rug", "idle_front", "idle_side"
        ]
        for name in names {
            var loaded: [NSImage] = []
            var i = 1
            while let url = Bundle.main.url(
                forResource: "mycoto_\(name)_\(i)",
                withExtension: "png",
                subdirectory: "room/sprites"
            ), let image = NSImage(contentsOf: url) {
                loaded.append(image)
                i += 1
            }
            if !loaded.isEmpty { anims[name] = loaded }
        }
        if let data = Bundle.main.url(forResource: "animations", withExtension: "json", subdirectory: "room/data")
            .flatMap({ try? Data(contentsOf: $0) }),
           let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let table = json["animations"] as? [String: Any] {
            for (key, value) in table {
                guard let obj = value as? [String: Any] else { continue }
                if let fps = obj["fps"] as? Double { animFps[key] = fps }
                else if let fps = obj["fps"] as? Int { animFps[key] = Double(fps) }
                if let loop = obj["loop"] as? Bool { animLoop[key] = loop }
                if let cycle = obj["cycle"] as? [Int] { animCycle[key] = cycle }
                else if let cycle = obj["cycle"] as? [NSNumber] { animCycle[key] = cycle.map(\.intValue) }
            }
        }
    }

    private func opaqueHeight(_ image: NSImage) -> CGFloat {
        guard let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
              let data = cg.dataProvider?.data, let ptr = CFDataGetBytePtr(data) else {
            return image.size.height
        }
        let bpp = max(cg.bitsPerPixel / 8, 1)
        var minY = cg.height, maxY = 0
        for y in 0..<cg.height {
            for x in 0..<cg.width {
                let idx = y * cg.bytesPerRow + x * bpp
                guard idx + 3 < CFDataGetLength(data) else { continue }
                if bpp >= 4, ptr[idx + 3] <= 20 { continue }
                if y < minY { minY = y }
                if y > maxY { maxY = y }
            }
        }
        guard maxY >= minY else { return image.size.height }
        return CGFloat(maxY - minY + 1) * (image.size.height / CGFloat(max(cg.height, 1)))
    }
}

final class PixelImageView: NSImageView {
    override func draw(_ dirtyRect: NSRect) {
        NSGraphicsContext.current?.imageInterpolation = .none
        super.draw(dirtyRect)
    }
}

final class PomodoroBadgeView: NSView {
    var stringValue = "25:00" { didSet { needsDisplay = true } }
    var isBreak = false { didSet { needsDisplay = true } }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.shadowColor = NSColor.black.cgColor
        layer?.shadowOpacity = 0.16
        layer?.shadowRadius = 4
        layer?.shadowOffset = NSSize(width: 0, height: -1)
    }

    required init?(coder: NSCoder) { fatalError() }

    override func draw(_ dirtyRect: NSRect) {
        super.draw(dirtyRect)
        let face = bounds.insetBy(dx: 1.5, dy: 1.5)
        let path = NSBezierPath(
            roundedRect: face,
            xRadius: face.height / 2,
            yRadius: face.height / 2
        )
        NSColor(calibratedWhite: 1, alpha: 0.97).setFill()
        path.fill()
        (isBreak
            ? NSColor(calibratedRed: 0.88, green: 0.61, blue: 0.59, alpha: 0.95)
            : NSColor(calibratedRed: 0.61, green: 0.65, blue: 0.82, alpha: 0.95)
        ).setStroke()
        path.lineWidth = 1.5
        path.stroke()

        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = .center
        let font = NSFont(name: "Avenir Next Medium", size: 17)
            ?? .monospacedDigitSystemFont(ofSize: 17, weight: .medium)
        let text = NSAttributedString(string: stringValue, attributes: [
            .font: font,
            .foregroundColor: NSColor(calibratedRed: 0.16, green: 0.17, blue: 0.23, alpha: 1),
            .paragraphStyle: paragraph,
            .kern: 0.7
        ])
        let textSize = text.size()
        text.draw(in: NSRect(
            x: bounds.minX,
            y: bounds.midY - textSize.height / 2,
            width: bounds.width,
            height: textSize.height
        ))
    }
}

final class BubbleView: NSView {
    private let effect = NSVisualEffectView()
    private let label = NSTextField(labelWithString: "")

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        effect.material = .popover
        effect.blendingMode = .behindWindow
        effect.state = .active
        effect.wantsLayer = true
        effect.layer?.cornerRadius = 12
        addSubview(effect)
        label.alignment = .center
        label.font = .systemFont(ofSize: 13, weight: .medium)
        label.textColor = .labelColor
        label.maximumNumberOfLines = 0
        label.lineBreakMode = .byWordWrapping
        effect.addSubview(label)
        isHidden = true
    }
    required init?(coder: NSCoder) { fatalError() }
    override func layout() {
        effect.frame = bounds
        label.frame = bounds.insetBy(dx: 10, dy: 7)
    }
    func show(_ text: String, assistantTint: Bool) {
        label.stringValue = text
        if assistantTint {
            effect.material = .hudWindow
            effect.layer?.backgroundColor = NSColor(
                calibratedRed: 0.72, green: 0.75, blue: 0.88, alpha: 0.94
            ).cgColor
            label.textColor = NSColor(calibratedWhite: 0.12, alpha: 1)
        } else {
            effect.material = .popover
            effect.layer?.backgroundColor = nil
            label.textColor = .labelColor
        }
        isHidden = false
    }

    func heightNeeded(for text: String, width: CGFloat) -> CGFloat {
        let font = label.font ?? .systemFont(ofSize: 13, weight: .medium)
        let bounds = (text as NSString).boundingRect(
            with: NSSize(width: max(40, width - 20), height: .greatestFiniteMagnitude),
            options: [.usesLineFragmentOrigin, .usesFontLeading],
            attributes: [.font: font]
        )
        return max(47, ceil(bounds.height) + 18)
    }
}

final class PetView: NSView {
    let sprite = PixelImageView()
    let bubble = BubbleView()
    let countdown = PomodoroBadgeView()
    var onClick: (() -> Void)?
    var onDragStarted: (() -> Void)?
    var onDragged: (() -> Void)?
    var onDragEnded: (() -> Void)?
    private var dragOffset = NSPoint.zero
    private var didDrag = false

    override init(frame: NSRect) {
        super.init(frame: frame)
        sprite.imageScaling = .scaleProportionallyUpOrDown
        countdown.isHidden = true
        addSubview(sprite); addSubview(bubble); addSubview(countdown)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func layout() {
        bubble.frame = NSRect(x: 2, y: 68, width: bounds.width - 4, height: max(47, bounds.height - 71))
        sprite.frame = NSRect(x: (bounds.width - 72) / 2, y: 0, width: 72, height: 66)
        countdown.frame = NSRect(x: (bounds.width - 104) / 2, y: 77, width: 104, height: 30)
    }
    override func mouseDown(with event: NSEvent) {
        didDrag = false
        if window != nil { dragOffset = event.locationInWindow }
    }
    override func mouseDragged(with event: NSEvent) {
        guard let window else { return }
        if !didDrag { onDragStarted?() }
        didDrag = true
        let p = NSEvent.mouseLocation
        window.setFrameOrigin(NSPoint(x: p.x - dragOffset.x, y: p.y - dragOffset.y))
        onDragged?()
    }
    override func mouseUp(with event: NSEvent) {
        if didDrag { onDragEnded?() } else { onClick?() }
    }
}

final class PetWindow: NSWindow {
    init(content: PetView) {
        super.init(contentRect: NSRect(x: 300, y: 300, width: 160, height: 118),
                   styleMask: [.borderless], backing: .buffered, defer: false)
        isOpaque = false; backgroundColor = .clear; hasShadow = false
        level = .floating; collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        isMovableByWindowBackground = false; contentView = content
    }
    override var canBecomeKey: Bool { true }
}

enum ChatSpeaker {
    case user, mycoto
}

final class ChatPanel: NSPanel {
    init(content: NSView) {
        super.init(
            contentRect: NSRect(origin: .zero, size: PhoneChatView.phoneSize),
            styleMask: [.borderless, .resizable],
            backing: .buffered,
            defer: false
        )
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        level = .floating
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        isReleasedWhenClosed = false
        isMovableByWindowBackground = true
        minSize = NSSize(width: 240, height: 360)
        maxSize = NSSize(width: 560, height: 860)
        contentView = content
        content.autoresizingMask = [.width, .height]
    }
    override var canBecomeKey: Bool { true }
}

final class PetController: NSObject {
    let view = PetView(frame: NSRect(x: 0, y: 0, width: 160, height: 118))
    lazy var window = PetWindow(content: view)
    private lazy var controlPanel = makeControlPanel()
    private lazy var chatPanel = makeChatPanel()
    private let modeLabel = NSTextField(labelWithString: "")
    private let assistantCard = NSTextField(wrappingLabelWithString: "No new assistant notifications.")
    private let tokenField = NSSecureTextField(string: "")
    private let connectButton = NSButton(title: "3 · Connect Mycoto", target: nil, action: nil)
    private let phone = PhoneChatView(frame: NSRect(origin: .zero, size: PhoneChatView.phoneSize))
    private var chatLane: ChatLane?
    private var pendingNextHobbyId: String?
    let hobbyChat = HobbyChat()
    private let askClient = AskShirleyClient()
    var canWhisper: Bool { PetCredentialStore.load() != nil }

    func whisper(_ message: String, completion: @escaping (Result<String, Error>) -> Void) {
        askClient.whisper(message, completion: completion)
    }
    private var controlSections: [NSView] = []
    private var alertedCalendarItems = Set<String>()
    private let sprites = SpriteStore()
    private var timer: Timer?
    private var direction = Direction.front
    private var frameIndex = 0
    private var target = NSPoint.zero
    private var pauseUntil = Date()
    private var bubbleUntil = Date.distantPast
    private var bubbleExpanded = false
    private var mode: PetMode = .random
    private var sleeping = false
    private var movementEnabled = true
    private var focusEnd: Date?
    private var pomodoroPhase: PomodoroPhase?
    private var nextBatteryCheck = Date()
    private var nextCalendarCheck = Date()
    private var nextAssistantCheck = Date()
    private var lastNoticeId: String?
    private var activeReaction: Reaction?
    private var reactionUntil = Date.distantPast
    private var isBeingDragged = false
    private var chatOpen = false
    private var chatPinned = false
    var onModeChanged: (() -> Void)?
    var onUsed: (() -> Void)?
    var onReachedHome: (() -> Void)?
    var onRequestHome: (() -> Void)?
    weak var chatAnchor: NSWindow?
    private(set) var lastInteraction = Date()
    private var headingHome = false
    private var homePoint = NSPoint.zero

    override init() {
        super.init()
        view.onClick = { [weak self] in self?.handlePetClick() }
        view.onDragStarted = { [weak self] in
            self?.isBeingDragged = true
            self?.activeReaction = .drag
            self?.noteInteraction()
        }
        view.onDragged = { [weak self] in
            guard let self, self.chatOpen else { return }
            self.positionChatPanel()
        }
        view.onDragEnded = { [weak self] in
            guard let self else { return }
            self.isBeingDragged = false
            self.react(.drag, seconds: 0.45)
            if self.chatOpen { self.positionChatPanel() } else { self.chooseTarget() }
        }
        installContextMenu()
        setFrame(); chooseTarget()
    }

    private func installContextMenu() {
        let menu = NSMenu(title: "Mycoto Controls")
        for (title, action) in [
            ("Chat with Mycoto", #selector(openChat)),
            ("Mycoto Settings…", #selector(openSettings)),
            ("Random Walk", #selector(modeRandom)),
            ("Follow Mouse", #selector(modeFollow)),
            ("Bottom Walk", #selector(modeBottom)),
            ("Work Mode", #selector(modeWork)),
            ("Work with me — 25 min", #selector(modeFocus)),
            ("Stay Here", #selector(modePaused)),
            ("Sleep", #selector(modeSleep)),
            ("Send Mycoto home", #selector(requestHome)),
            ("Say hello", #selector(contextHello)),
            ("Quit Mycoto", #selector(contextQuit))
        ] {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: "")
            item.target = self
            menu.addItem(item)
        }
        view.menu = menu
    }

    private func makeChatPanel() -> NSPanel {
        let connected = PetCredentialStore.load() != nil
        phone.composerEnabled = connected
        phone.setPlaceholder(connected ? "type here…" : "connect in settings first…")
        phone.onSend = { [weak self] text in self?.sendAskShirley(text) }
        phone.onClose = { [weak self] in self?.closeChat() }
        phone.onSettings = { [weak self] in self?.openSettings() }
        phone.onPickLane = { [weak self] lane in self?.beginLane(lane) }
        phone.onChip = { [weak self] id, label in self?.chipPicked(id, label) }
        hobbyChat.surface = self
        hobbyChat.whisper = { [weak self] prompt, done in
            guard let self, self.canWhisper else { done(.failure(NSError(domain: "Mycoto", code: 401))); return }
            self.askClient.whisper(prompt, completion: done)
        }
        if !connected {
            phone.greetIfNeeded("connect me once in settings, then we can text here.")
            phone.showLanes(false)
        }
        let panel = ChatPanel(content: phone)
        NotificationCenter.default.addObserver(self, selector: #selector(chatMoved), name: NSWindow.didMoveNotification, object: panel)
        NotificationCenter.default.addObserver(self, selector: #selector(chatResized), name: NSWindow.didResizeNotification, object: panel)
        return panel
    }

    @objc private func chatMoved() {
        if chatOpen { chatPinned = true }
    }

    @objc private func chatResized() {
        if chatOpen {
            chatPinned = true
            phone.needsLayout = true
            phone.layoutSubtreeIfNeeded()
        }
    }

    private func makeControlPanel() -> NSPanel {
        let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 380, height: 505),
                            styleMask: [.titled, .closable, .utilityWindow], backing: .buffered, defer: false)
        panel.title = "Mycoto Settings"
        panel.level = .floating
        panel.isReleasedWhenClosed = false
        let root = NSStackView()
        root.orientation = .vertical; root.alignment = .leading; root.spacing = 12
        root.edgeInsets = NSEdgeInsets(top: 18, left: 20, bottom: 18, right: 20)

        let title = NSTextField(labelWithString: "Mycoto settings")
        title.font = .systemFont(ofSize: 21, weight: .bold)
        root.addArrangedSubview(title)
        modeLabel.font = .systemFont(ofSize: 12, weight: .medium)
        modeLabel.textColor = .secondaryLabelColor
        root.addArrangedSubview(modeLabel)

        let tabs = NSSegmentedControl(labels: ["Connection", "Movement", "Access"], trackingMode: .selectOne, target: self, action: #selector(switchControlSection(_:)))
        tabs.selectedSegment = 0
        tabs.widthAnchor.constraint(equalToConstant: 340).isActive = true
        root.addArrangedSubview(tabs)

        let assistant = NSStackView()
        assistant.orientation = .vertical; assistant.alignment = .leading; assistant.spacing = 10
        assistant.widthAnchor.constraint(equalToConstant: 340).isActive = true
        assistant.heightAnchor.constraint(equalToConstant: 345).isActive = true
        let assistantHeading = NSTextField(labelWithString: PetCredentialStore.load() == nil ? "Connect Mycoto to your website" : "Mycoto is connected")
        assistantHeading.font = .systemFont(ofSize: 15, weight: .semibold)
        assistant.addArrangedSubview(assistantHeading)
        let assistantIntro = NSTextField(wrappingLabelWithString: PetCredentialStore.load() == nil
            ? "Create a Mycoto token in your website's Owner mode, then paste it here once. Mycoto saves it securely—you do not need to find or open Keychain."
            : "Click Mycoto whenever you want to talk. She shares the website's owner memory, conversations, and tools.")
        assistantIntro.textColor = .secondaryLabelColor; assistantIntro.preferredMaxLayoutWidth = 340
        assistant.addArrangedSubview(assistantIntro)
        if PetCredentialStore.load() == nil {
            let openButton = NSButton(title: "1 · Open Owner mode on website", target: self, action: #selector(openTokenPage))
            openButton.bezelStyle = .rounded; openButton.widthAnchor.constraint(equalToConstant: 340).isActive = true
            assistant.addArrangedSubview(openButton)
            tokenField.placeholderString = "2 · Paste Mycoto token (starts with ask_)"
            tokenField.widthAnchor.constraint(equalToConstant: 340).isActive = true
            assistant.addArrangedSubview(tokenField)
            connectButton.target = self; connectButton.action = #selector(saveDeviceToken)
            connectButton.bezelStyle = .rounded; connectButton.keyEquivalent = "\r"
            connectButton.widthAnchor.constraint(equalToConstant: 340).isActive = true
            assistant.addArrangedSubview(connectButton)
        }
        let divider = NSBox(); divider.boxType = .separator
        divider.widthAnchor.constraint(equalToConstant: 340).isActive = true
        assistant.addArrangedSubview(divider)
        assistantCard.font = .systemFont(ofSize: 12, weight: .medium)
        assistantCard.textColor = .secondaryLabelColor; assistantCard.maximumNumberOfLines = 7
        assistantCard.preferredMaxLayoutWidth = 340
        assistant.addArrangedSubview(assistantCard)
        let movement = NSStackView()
        movement.orientation = .vertical; movement.alignment = .leading; movement.spacing = 12
        movement.widthAnchor.constraint(equalToConstant: 340).isActive = true
        movement.heightAnchor.constraint(equalToConstant: 345).isActive = true
        let movementIntro = NSTextField(wrappingLabelWithString: "Choose one behavior. Work stays outside visible windows; Focus parks her quietly in the lower-right corner.")
        movementIntro.textColor = .secondaryLabelColor; movementIntro.preferredMaxLayoutWidth = 340
        movement.addArrangedSubview(movementIntro)
        let modeSpecs: [[(String, Selector)]] = [
            [("Wander", #selector(modeRandom)), ("Follow mouse", #selector(modeFollow))],
            [("Bottom edge", #selector(modeBottom)), ("Work", #selector(modeWork))],
            [("Pomodoro · 25 + 5", #selector(modeFocus)), ("Stay here", #selector(modePaused))],
            [("Sleep", #selector(modeSleep))]
        ]
        let modeRows: [[NSView]] = modeSpecs.map { row in row.map { title, action in
            let button = NSButton(title: title, target: self, action: action)
            button.bezelStyle = .rounded; button.widthAnchor.constraint(equalToConstant: row.count == 1 ? 340 : 164).isActive = true
            return button
        }}
        let grid = NSGridView(views: modeRows)
        grid.rowSpacing = 10; grid.columnSpacing = 10
        movement.addArrangedSubview(grid)

        let access = NSStackView()
        access.orientation = .vertical; access.alignment = .leading; access.spacing = 12
        access.widthAnchor.constraint(equalToConstant: 340).isActive = true
        access.heightAnchor.constraint(equalToConstant: 345).isActive = true
        let accessTitle = NSTextField(labelWithString: "Optional local awareness")
        accessTitle.font = .systemFont(ofSize: 15, weight: .semibold)
        access.addArrangedSubview(accessTitle)
        let privacy = NSTextField(wrappingLabelWithString: "Calendar and Reminders stay permission-gated on this Mac. Mycoto only checks what is coming up soon so she can nudge you; it does not send those databases to your website.")
        privacy.textColor = .secondaryLabelColor; privacy.preferredMaxLayoutWidth = 340
        access.addArrangedSubview(privacy)
        let calendarButton = NSButton(title: "Enable Calendar & Reminders", target: self, action: #selector(enableCalendar))
        calendarButton.bezelStyle = .rounded; calendarButton.widthAnchor.constraint(equalToConstant: 340).isActive = true
        access.addArrangedSubview(calendarButton)
        let notificationNote = NSTextField(wrappingLabelWithString: "Mycoto notifications come from your shared assistant inbox: learning reviews, website digests, and future connected sources.")
        notificationNote.textColor = .secondaryLabelColor; notificationNote.preferredMaxLayoutWidth = 340
        access.addArrangedSubview(notificationNote)
        let previewButton = NSButton(title: "Preview notification bubble", target: self, action: #selector(previewNotificationBubble))
        previewButton.bezelStyle = .rounded; previewButton.widthAnchor.constraint(equalToConstant: 340).isActive = true
        access.addArrangedSubview(previewButton)

        controlSections = [assistant, movement, access]
        movement.isHidden = true; access.isHidden = true
        root.addArrangedSubview(assistant); root.addArrangedSubview(movement); root.addArrangedSubview(access)
        panel.contentView = root
        updateModeUI()
        return panel
    }

    @objc private func switchControlSection(_ sender: NSSegmentedControl) {
        for (index, section) in controlSections.enumerated() { section.isHidden = index != sender.selectedSegment }
    }

    @objc private func openTokenPage() {
        guard let url = URL(string: "https://shirleyxzhang.com/ask") else { return }
        NSWorkspace.shared.open(url)
        speak("open Owner mode, then Private tools, then Session.", seconds: 9)
    }

    @objc private func previewNotificationBubble() {
        showAssistantNotice(
            title: "Mycoto noticed something worth reviewing.",
            body: "This is a deliberately longer notification so you can see that every word wraps inside the bubble instead of spilling past its edges.",
            source: "preview"
        )
    }

    private func showControls() {
        sleeping = false
        updateModeUI()
        controlPanel.center()
        controlPanel.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        direction = .front; frameIndex = 1; setFrame()
        speak(personalityLine(), seconds: 5)
    }

    private func handlePetClick() {
        noteInteraction()
        react(.click, seconds: 0.7)
        // Open immediately so Follow Mouse cannot move her out from under the click.
        toggleChat()
    }

    private func positionChatPanel() {
        guard !chatPinned else { return }
        guard let area = (window.screen ?? NSScreen.main)?.visibleFrame else { return }
        let size = chatPanel.frame.size.width > 10 ? chatPanel.frame.size : PhoneChatView.phoneSize
        let anchor = (chatAnchor ?? window).frame
        var x = anchor.minX - size.width - 12
        if x < area.minX + 8 {
            x = min(anchor.maxX + 12, area.maxX - size.width - 8)
        }
        var y = min(max(anchor.minY, area.minY + 8), area.maxY - size.height - 8)
        if y + size.height > area.maxY {
            y = max(area.minY + 8, area.maxY - size.height - 8)
        }
        chatPanel.setFrame(NSRect(x: x, y: y, width: size.width, height: size.height), display: true)
    }

    private func toggleChat() {
        if chatOpen { closeChatSession(); return }
        if !view.bubble.isHidden { hideBubble() }
        chatOpen = true
        positionChatPanel()
        phone.transcript.relayoutAndScroll()
        chatPanel.alphaValue = 0
        chatPanel.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.22
            chatPanel.animator().alphaValue = 1
        }
        chatLane = nil
        if PetCredentialStore.load() != nil { phone.showLanes(true) }
        if phone.composerEnabled { phone.focusComposer() }
    }

    @objc func openChat() { noteInteraction(); toggleChat() }

    /// Open straight into a lane. With a hobby id, her first line asks for its next bit
    /// and the reply is saved as that hobby's next step.
    func openChatLane(_ lane: ChatLane, nextHobbyId: String?) {
        noteInteraction()
        if !chatOpen { toggleChat() }
        phone.showLanes(false)
        chatLane = lane
        pendingNextHobbyId = nextHobbyId
        if let id = nextHobbyId, let hobby = HobbyBook.shared.byId(id) {
            appendChat(role: "mycoto", text: "okay. what's the next bit of \(hobby.name)? right now I have \"\(hobby.restart)\". say it however.")
            phone.focusComposer()
        } else {
            beginLane(lane)
        }
    }
    @objc private func closeChat() { closeChatSession() }
    /// Open chat straight into a scripted, chip-first conversation.
    func openScripted(_ start: (HobbyChat) -> Void) {
        noteInteraction()
        if !chatOpen { toggleChat() }
        phone.showLanes(false)
        // Scripted chats work offline; only free chat needs the website brain.
        phone.composerEnabled = true
        phone.setPlaceholder("type here…")
        chatLane = .track
        start(hobbyChat)
        phone.focusComposer()
    }

    private func chipPicked(_ id: String, _ label: String) {
        appendChat(role: "you", text: label)
        if hobbyChat.isActive {
            hobbyChat.pick(id)
            return
        }
        phone.clearChips()
        if id == "tiny" { hobbyChat.beginTrack() }
    }

    private func closeChatSession() {
        chatOpen = false
        chatPinned = false
        chatLane = nil
        pendingNextHobbyId = nil
        phone.showLanes(PetCredentialStore.load() != nil)
        chatPanel.orderOut(nil)
        chooseTarget()
    }

    private func beginLane(_ lane: ChatLane) {
        chatLane = lane
        switch lane {
        case .obstacles:
            appendChat(role: "mycoto", text: "okay. what's going on? I'll try it on like it's mine. I usually have the same problem.")
        case .track:
            hobbyChat.beginTrack()
        case .about:
            if let thing = KeepsakeBook.shared.recent.first {
                appendChat(role: "mycoto", text: "oh, you want to hear about me? okay. I brought back \(thing.title) today. \(thing.spoken)")
            } else if let hobby = HobbyBook.shared.hobbies.first {
                let mine = MycotoMind.shared.craft(for: hobby)
                appendChat(role: "mycoto", text: "oh, you want to hear about ME. I'm working on \(mine.project). it's \(MycotoMind.stage(mine)).")
            } else {
                appendChat(role: "mycoto", text: "oh, you want to hear about ME. honestly the plant and I had a big day.")
            }
        }
        phone.focusComposer()
    }
    @objc func openSettings() {
        if chatOpen { closeChatSession() }
        showControls()
    }

    private func updateModeUI() {
        if mode == .focus {
            modeLabel.stringValue = pomodoroPhase == .breakTime
                ? "Now: Pomodoro · 5-minute break"
                : "Now: Pomodoro · 25-minute focus"
        } else {
            modeLabel.stringValue = "Now: \(mode.rawValue)"
        }
    }

    @objc private func modeRandom() { setMode(.random) }
    @objc private func modeFollow() { setMode(.follow) }
    @objc private func modeBottom() { setMode(.bottom) }
    @objc private func modeWork() { setMode(.work) }
    @objc private func modeFocus() { isFocusing ? stopFocus() : startFocus() }
    @objc private func modePaused() { setMode(.paused) }
    @objc private func modeSleep() { setMode(.sleep) }
    func requestCalendarAccess() { enableCalendar() }

    /// For debug snapshots.
    var chatSnapshotView: NSView? { chatPanel.contentView }

    /// Calendar is Google Calendar, linked once in the Obsidian Mycoto (Calendar → link). Nothing to grant here.
    @objc private func enableCalendar() {
        let cal = GoogleCalendar.shared
        if cal.isLinked {
            let stale = cal.isStale ? " (Obsidian hasn't refreshed it in a while; open Obsidian to update.)" : ""
            assistantCard.stringValue = "Google Calendar: linked through the Obsidian Mycoto.\(stale)"
            speak("I can see your Google Calendar through the Obsidian Mycoto.", seconds: 7)
        } else {
            assistantCard.stringValue = "Google Calendar: not linked. In the Obsidian Mycoto, open Calendar and paste your calendar's secret iCal link."
            speak("link Google Calendar in the Obsidian Mycoto, and I'll see it too.", seconds: 8)
        }
    }

    @objc private func saveDeviceToken() {
        let token = tokenField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard token.hasPrefix("ask_"), PetCredentialStore.save(token) else {
            speak("that device token doesn't look right.", seconds: 7); return
        }
        tokenField.stringValue = ""
        tokenField.isEnabled = false; connectButton.isEnabled = false
        phone.composerEnabled = true
        phone.setPlaceholder("type here…")
        assistantCard.stringValue = "Mycoto connected. Notifications and chat now share the website brain."
        speak("connected—i'm Mycoto, and i share your website brain ♡", seconds: 9, assistantTint: true)
        nextAssistantCheck = Date()
    }

    @objc private func sendAskShirley(_ message: String) {
        let message = message.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !message.isEmpty else { return }
        var shown = false
        if hobbyChat.isActive {
            appendChat(role: "you", text: message)
            shown = true
            if hobbyChat.receive(message) { return }
        }
        phone.clearChips()
        phone.composerEnabled = false
        if chatLane == nil {
            chatLane = .obstacles
            phone.showLanes(false)
        }
        let lane = chatLane ?? .obstacles
        var learned: [Hobby] = []
        var tracked: [HobbyBook.TrackChange] = []
        var addedTasks: [MycotoTask] = []
        if lane == .track, let id = pendingNextHobbyId, let hobby = HobbyBook.shared.byId(id) {
            pendingNextHobbyId = nil
            HobbyBook.shared.setNext(id, message)
            MycotoMind.shared.note("next_told", id)
            MycotoMind.shared.noteAnswer("next:\(id)", message)
            tracked = [HobbyBook.TrackChange(name: hobby.name, kind: .next, detail: HobbyBook.shared.byId(id)?.restart ?? message)]
        } else if lane == .track {
            if let tasks = TaskBook.taskText(message) {
                addedTasks = TaskBook.shared.addList(tasks)
            }
            if addedTasks.isEmpty {
                learned = HobbyBook.shared.learnFromSpeech(message)
                tracked = HobbyBook.shared.ingestTrack(message)
            }
        } else {
            learned = HobbyBook.shared.learnFromSpeech(message)
        }
        var kept: KeptThing?
        if lane == .obstacles, KeepBook.isAgreement(message), let last = askClient.lastMycotoLine() {
            let phrase = KeepBook.quotedPhrase(in: last) ?? String(last.prefix(40))
            kept = KeepBook.shared.keep(phrase: phrase, claim: last, source: "chat")
            MycotoMind.shared.note("guess_yes", phrase)
            MycotoMind.shared.noteAnswer("guess:\(phrase.lowercased())", "that's it")
        }
        assistantCard.stringValue = "You: \(message)\nMycoto is thinking…"
        if !shown { appendChat(role: "you", text: message) }
        appendChat(role: "mycoto", text: "…")
        askClient.ask(message, lane: lane) { [weak self] result in
            guard let self else { return }
            self.phone.composerEnabled = true
            self.phone.focusComposer()
            switch result {
            case .success(let answer):
                self.assistantCard.stringValue = "Mycoto: \(answer)"
                self.removeThinkingLine()
                self.appendChat(role: "mycoto", text: answer)
                if let kept {
                    let close = answer.lowercased()
                    let closed = close.contains("keep") || close.contains("thank") || close.contains("we'll work")
                    if !closed {
                        self.appendChat(role: "mycoto", text: KeepBook.shared.closeLine(phrase: kept.phrase))
                    }
                }
                if !addedTasks.isEmpty {
                    var world = LifeWorld()
                    world.hour = Double(Calendar.current.component(.hour, from: Date()))
                    SkipBoard.shared.refresh(world: world)
                    let names = addedTasks.map(\.title).joined(separator: ", ")
                    var note = "on your list: \(names)."
                    if let skip = SkipBoard.shared.notice { note += " if today gets tight, \(skip.title) is the one I'd let wait." }
                    self.appendChat(role: "mycoto", text: note)
                } else if !tracked.isEmpty {
                    let bits = tracked.map(\.line).joined(separator: "\n")
                    self.appendChat(role: "mycoto", text: "also keeping:\n\(bits)")
                }
                _ = learned
                // Every chat can end in an action.
                if lane != .about { self.phone.showChips([("tiny", "turn this into a tiny step")]) }
                self.speak(answer, seconds: max(8, min(35, Double(answer.count) / 10)), assistantTint: true)
            case .failure(let error):
                self.assistantCard.stringValue = error.localizedDescription
                self.removeThinkingLine()
                self.appendChat(role: "mycoto", text: "i couldn't reach the website brain. try again?")
                self.speak("i couldn't reach the website brain. check my connection settings?", seconds: 9)
            }
        }
    }

    fileprivate func appendChat(role: String, text: String) {
        phone.transcript.append(speaker: role == "you" ? .user : .mycoto, text: text)
    }

    fileprivate func removeThinkingLine() {
        phone.transcript.removeLastThinkingMessage()
    }

    @objc private func contextToggleMovement() { toggleMovement() }
    @objc private func contextToggleFollow() { toggleFollow() }
    @objc private func contextToggleSleep() { toggleSleep() }
    @objc private func contextToggleFocus() { isFocusing ? stopFocus() : startFocus() }
    @objc private func contextHello() { speak("hi shirley ♡") }
    @objc private func contextQuit() { NSApp.terminate(nil) }

    func start(showWindow: Bool = true) {
        if showWindow { window.orderFrontRegardless() }
        timer = Timer.scheduledTimer(withTimeInterval: 0.12, repeats: true) { [weak self] _ in self?.tick() }
        RunLoop.main.add(timer!, forMode: .common)
        if showWindow { speak("hi shirley ♡", seconds: 3) }
    }

    private func tick() {
        if Date() > bubbleUntil && !view.bubble.isHidden { hideBubble() }
        checkFocus()
        if Date() > nextBatteryCheck { checkBattery(); nextBatteryCheck = Date().addingTimeInterval(90) }
        if Date() > nextCalendarCheck { checkCalendarAndReminders(); nextCalendarCheck = Date().addingTimeInterval(60) }
        if Date() > nextAssistantCheck { checkAskShirleyNotifications(); nextAssistantCheck = Date().addingTimeInterval(45) }
        if !window.isVisible { return }
        if headingHome {
            walkHomeTick()
            return
        }
        if isBeingDragged {
            setReactionFrame(.drag)
            return
        }
        if chatOpen {
            if let reaction = activeReaction, Date() < reactionUntil {
                setReactionFrame(reaction)
            } else {
                activeReaction = nil
                direction = .front
                setFrame(index: 1)
            }
            return
        }
        if let reaction = activeReaction {
            if Date() < reactionUntil {
                setReactionFrame(reaction)
                return
            }
            activeReaction = nil
        }
        if mode == .sleep {
            setReactionFrame(.sleep)
            return
        }
        guard movementEnabled, !sleeping, mode != .paused, mode != .sleep, Date() >= pauseUntil else { return }

        if mode == .follow {
            let mouse = NSEvent.mouseLocation
            target = NSPoint(x: mouse.x - window.frame.width / 2, y: mouse.y - 25)
        }
        let p = window.frame.origin
        let dx = target.x - p.x, dy = target.y - p.y
        let distance = hypot(dx, dy)
        // Follow mode settles while the pointer is still over the sprite.  The
        // wider dead zone prevents jitter and makes her easy to click.
        let stopDistance: CGFloat = mode == .follow ? 34 : 8
        if distance < stopDistance {
            direction = .front; frameIndex = 1
            if mode == .focus { setReactionFrame(.focus) }
            else if mode == .work { setReactionFrame(.work) }
            else { setFrame() }
            if mode == .follow || mode == .focus || mode == .work { return }
            pauseUntil = Date().addingTimeInterval(Double.random(in: 2...7))
            if Int.random(in: 0..<5) == 0 { speak(personalityLine(), seconds: 3) }
            chooseTarget(); return
        }
        if abs(dx) > abs(dy) { direction = dx > 0 ? .right : .left } else { direction = dy > 0 ? .back : .front }
        let speed: CGFloat = mode == .follow ? 7 : 9
        let step = min(speed, distance)
        let next = NSPoint(x: p.x + dx / distance * step, y: p.y + dy / distance * step)
        window.setFrameOrigin(clamped(next))
        frameIndex = (frameIndex + 1) % 4
        setFrame(index: [0, 1, 2, 1][frameIndex])
    }

    private func walkHomeTick() {
        target = homePoint
        let p = window.frame.origin
        let dx = target.x - p.x, dy = target.y - p.y
        let distance = hypot(dx, dy)
        if distance < 28 {
            headingHome = false
            onReachedHome?()
            return
        }
        if abs(dx) > abs(dy) { direction = dx > 0 ? .right : .left } else { direction = dy > 0 ? .back : .front }
        let step = min(10, distance)
        window.setFrameOrigin(clamped(NSPoint(x: p.x + dx / distance * step, y: p.y + dy / distance * step)))
        frameIndex = (frameIndex + 1) % 4
        setFrame(index: [0, 1, 2, 1][frameIndex])
    }

    func noteInteraction() {
        lastInteraction = Date()
        onUsed?()
    }

    var isChatting: Bool { chatOpen }

    func closeChatIfOpen() {
        if chatOpen { closeChatSession() }
    }

    func showFront(at origin: NSPoint) {
        headingHome = false
        window.setFrameOrigin(clamped(origin))
        window.level = .floating
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.orderFrontRegardless()
        setMode(.random)
        noteInteraction()
    }

    func hideFront() {
        headingHome = false
        closeChatIfOpen()
        window.orderOut(nil)
        onModeChanged?()
    }

    func beginWalkHome(to point: NSPoint) {
        headingHome = true
        homePoint = point
        pauseUntil = .distantPast
        sleeping = false
        if mode == .sleep || mode == .paused { mode = .random }
        speak("heading home ♡", seconds: 3)
        onModeChanged?()
    }

    @objc func requestHome() { onRequestHome?() }

    private func chooseTarget() {
        let screen = window.screen ?? NSScreen.main
        guard let area = screen?.visibleFrame else { return }
        switch mode {
        case .bottom:
            target = NSPoint(x: CGFloat.random(in: area.minX...(area.maxX - window.frame.width)), y: area.minY)
        case .focus:
            target = NSPoint(x: area.maxX - window.frame.width - 12, y: area.minY + 8)
        case .work:
            target = unobstructedEdgePoint(in: area)
        default:
            target = NSPoint(x: CGFloat.random(in: area.minX...(area.maxX - window.frame.width)),
                             y: CGFloat.random(in: area.minY...(area.maxY - window.frame.height)))
        }
    }

    private func clamped(_ point: NSPoint) -> NSPoint {
        guard let area = (window.screen ?? NSScreen.main)?.visibleFrame else { return point }
        return NSPoint(x: min(max(point.x, area.minX), area.maxX - window.frame.width),
                       y: min(max(point.y, area.minY), area.maxY - window.frame.height))
    }

    private func setFrame(index: Int? = nil) {
        let i = index ?? min(frameIndex, 2)
        view.sprite.image = sprites.frames[direction]?[i]
    }

    private func setReactionFrame(_ reaction: Reaction) {
        let index = Int(Date().timeIntervalSinceReferenceDate / 0.28) % 3
        if let frames = sprites.reactions[reaction], !frames.isEmpty {
            view.sprite.image = frames[min(index, frames.count - 1)]
        } else {
            direction = .front; setFrame(index: 1)
        }
    }

    private func react(_ reaction: Reaction, seconds: TimeInterval) {
        activeReaction = reaction
        reactionUntil = Date().addingTimeInterval(seconds)
        setReactionFrame(reaction)
    }

    private func unobstructedEdgePoint(in area: NSRect) -> NSPoint {
        let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
        let info = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] ?? []
        let ownPID = ProcessInfo.processInfo.processIdentifier
        let screenTop = NSScreen.screens.map { $0.frame.maxY }.max() ?? area.maxY
        let occupied: [CGRect] = info.compactMap { row in
            guard (row[kCGWindowOwnerPID as String] as? Int32) != ownPID,
                  (row[kCGWindowLayer as String] as? Int) == 0,
                  let dict = row[kCGWindowBounds as String] as? [String: CGFloat] else { return nil }
            let x = dict["X"] ?? 0, topY = dict["Y"] ?? 0
            let width = dict["Width"] ?? 0, height = dict["Height"] ?? 0
            return CGRect(x: x, y: screenTop - topY - height, width: width, height: height)
        }
        let candidates = stride(from: area.minX + 8, through: area.maxX - window.frame.width - 8, by: 56).map {
            NSPoint(x: $0, y: area.minY + 4)
        }
        return candidates.first { point in
            let petRect = CGRect(x: point.x, y: point.y, width: window.frame.width, height: window.frame.height)
            return !occupied.contains { $0.intersects(petRect) }
        } ?? NSPoint(x: area.minX + 8, y: area.minY + 4)
    }

    private func personalityLine() -> String {
        var lines = [
            "out for a walk. very official business.",
            "I'm looking for pebbles. don't mind me.",
            "the plant says hi. I'm translating.",
            "is it snack o'clock? asking for me.",
            "bring me back inside whenever."
        ]
        if let hobby = HobbyBook.shared.hobbies.randomElement() {
            let mine = MycotoMind.shared.craft(for: hobby)
            lines.append("thinking about \(mine.project). it's \(MycotoMind.stage(mine)).")
        }
        if let skip = SkipBoard.shared.notice {
            lines.append("psst. \(skip.title) can wait.")
        }
        return lines.randomElement()!
    }

    func speak(_ text: String, seconds: TimeInterval = 5, assistantTint: Bool = false) {
        if chatOpen {
            react(assistantTint ? .notify : .click, seconds: 0.7)
            return
        }
        let width: CGFloat = text.count > 55 ? 340 : 220
        let wantedBubbleHeight = view.bubble.heightNeeded(for: text, width: width)
        let area = (window.screen ?? NSScreen.main)?.visibleFrame
        let maximumHeight = max(118, (area?.height ?? 700) - 40)
        let height = min(maximumHeight, 71 + wantedBubbleHeight)
        let oldFrame = window.frame
        let centerX = oldFrame.midX
        var originY = oldFrame.minY
        if let area { originY = min(originY, area.maxY - height) }
        window.setFrame(NSRect(x: centerX - width / 2, y: originY, width: width, height: height), display: true)
        bubbleExpanded = true
        view.bubble.show(text, assistantTint: assistantTint)
        bubbleUntil = Date().addingTimeInterval(seconds)
    }

    private func hideBubble() {
        view.bubble.isHidden = true
        guard bubbleExpanded else { return }
        let oldFrame = window.frame
        window.setFrame(NSRect(x: oldFrame.midX - 80, y: oldFrame.minY, width: 160, height: 118), display: true)
        bubbleExpanded = false
    }
    func setMode(_ newMode: PetMode) {
        noteInteraction()
        headingHome = false
        mode = newMode; sleeping = newMode == .sleep; movementEnabled = true
        if newMode != .focus {
            focusEnd = nil; pomodoroPhase = nil; view.countdown.isHidden = true
        }
        pauseUntil = Date(); chooseTarget(); updateModeUI()
        let messages: [PetMode: String] = [.random: "i'll explore a little.", .follow: "okay, lead the way :) ", .bottom: "i'll keep to the bottom.", .work: "work mode. i'll stay out of your way.", .focus: "25 minutes. i'll keep the time from the corner.", .paused: "i'll stay right here.", .sleep: "z z z..."]
        speak(messages[newMode] ?? personalityLine(), seconds: newMode == .sleep ? 60 : 5)
        onModeChanged?()
    }
    func toggleFollow() { setMode(mode == .follow ? .random : .follow) }
    func toggleMovement() { setMode(mode == .paused ? .random : .paused) }
    func toggleSleep() { setMode(mode == .sleep ? .random : .sleep) }
    func startFocus(minutes: Int = 25) {
        pomodoroPhase = .focus
        focusEnd = Date().addingTimeInterval(TimeInterval(minutes * 60))
        view.countdown.isHidden = !window.isVisible
        updatePomodoroBadge()
        setMode(.focus)
    }
    func stopFocus() {
        focusEnd = nil; pomodoroPhase = nil; view.countdown.isHidden = true
        setMode(.random)
        speak("pomodoro stopped. we can begin again whenever you want.")
    }
    var isFollowing: Bool { mode == .follow }
    var isMoving: Bool { mode != .paused && mode != .sleep }
    var isSleeping: Bool { mode == .sleep }
    var isFocusing: Bool { focusEnd != nil }
    var focusEndsAt: Date? { focusEnd }
    private(set) var unreadCount = 0

    func pomodoroClock() -> (text: String, isBreak: Bool)? {
        guard let end = focusEnd, let phase = pomodoroPhase else { return nil }
        let remaining = max(0, Int(ceil(end.timeIntervalSinceNow)))
        return (String(format: "%02d:%02d", remaining / 60, remaining % 60), phase == .breakTime)
    }

    private func checkFocus() {
        guard let end = focusEnd, let phase = pomodoroPhase else { return }
        if Date() < end {
            updatePomodoroBadge()
            return
        }
        ringPomodoro()
        switch phase {
        case .focus:
            pomodoroPhase = .breakTime
            focusEnd = Date().addingTimeInterval(5 * 60)
            updatePomodoroBadge()
            updateModeUI()
            react(.notify, seconds: 1.8)
            speak("focus complete ♡ five minute break—stand up, look away, get water.", seconds: 15, assistantTint: true)
        case .breakTime:
            focusEnd = nil; pomodoroPhase = nil; view.countdown.isHidden = true
            setMode(.random)
            speak("break complete. ready for the next little world?", seconds: 12, assistantTint: true)
        }
    }

    private func updatePomodoroBadge() {
        guard let end = focusEnd, let phase = pomodoroPhase else {
            view.countdown.isHidden = true; return
        }
        let remaining = max(0, Int(ceil(end.timeIntervalSinceNow)))
        view.countdown.stringValue = String(format: "%02d:%02d", remaining / 60, remaining % 60)
        view.countdown.toolTip = phase == .focus ? "Pomodoro focus time" : "Pomodoro break time"
        view.countdown.isBreak = phase == .breakTime
        view.countdown.isHidden = !window.isVisible
    }

    private func ringPomodoro() {
        for delay in [0.0, 0.42, 0.84] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                if let sound = NSSound(named: NSSound.Name("Glass")) {
                    sound.play()
                } else {
                    NSSound.beep()
                }
            }
        }
    }
    private func checkBattery() {
        guard let snapshot = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
              let list = IOPSCopyPowerSourcesList(snapshot)?.takeRetainedValue() as? [CFTypeRef] else { return }
        for source in list {
            guard let info = IOPSGetPowerSourceDescription(snapshot, source)?.takeUnretainedValue() as? [String: Any],
                  let level = info[kIOPSCurrentCapacityKey] as? Int else { continue }
            if level <= 10 { speak("battery is at \(level)%! charger please ;-;", seconds: 12) }
        }
    }

    private func checkCalendarAndReminders() {
        let now = Date()
        guard let event = GoogleCalendar.shared.next(after: now),
              event.start.timeIntervalSince(now) <= 15 * 60 else { return }
        let key = "\(event.title)|\(event.start.timeIntervalSince1970)"
        guard !alertedCalendarItems.contains(key) else { return }
        alertedCalendarItems.insert(key)
        let minutes = max(0, Int(event.start.timeIntervalSince(now) / 60))
        showAssistantNotice(title: event.title, body: "in \(minutes) min.", source: "calendar")
    }

    private func showAssistantNotice(title: String, body: String, source: String) {
        assistantCard.stringValue = "\(source.capitalized): \(title)\n\(body)"
        speak("\(title) \(body)", seconds: 15, assistantTint: true)
        direction = .front; frameIndex = 1; react(.notify, seconds: 1.5)
        pauseUntil = Date().addingTimeInterval(8)
    }

    private func checkAskShirleyNotifications() {
        askClient.unreadNotifications { [weak self] notices in
            guard let self else { return }
            self.unreadCount = notices.count
            guard let notice = notices.first, notice.id != self.lastNoticeId else { return }
            self.lastNoticeId = notice.id
            self.showAssistantNotice(title: notice.title, body: notice.body, source: notice.source)
            self.askClient.markRead(notice.id)
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private let pet = PetController()
    private let room = RoomController()
    private var companion: Companion!
    private var statusItem: NSStatusItem!
    private let menu = NSMenu()

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        if let icon = NSImage(systemSymbolName: "heart.fill", accessibilityDescription: "Mycoto controls") {
            icon.isTemplate = true
            statusItem.button?.image = icon
            statusItem.button?.imagePosition = .imageOnly
        } else {
            statusItem.button?.title = "♥"
        }
        statusItem.button?.toolTip = "Mycoto controls"
        statusItem.menu = menu
        companion = Companion(pet: pet, room: room)
        pet.onRequestHome = { [weak self] in self?.companion.sendHome() }
        pet.onModeChanged = { [weak self] in self?.rebuildMenu() }
        companion.onMenuNeedsUpdate = { [weak self] in self?.rebuildMenu() }
        rebuildMenu()
        companion.start()
    }

    private func rebuildMenu() {
        menu.removeAllItems()
        add("Chat with Mycoto", #selector(chat))
        add("Mycoto Settings…", #selector(settings))
        menu.addItem(.separator())
        add(companion.isOutFront ? "Send Mycoto home  (⌥⇧M)" : "Summon Mycoto  (⌥⇧M)", #selector(toggleSummon))
        menu.addItem(.separator())
        add(pet.isMoving ? "Pause wandering" : "Resume wandering", #selector(toggleMovement))
        add(pet.isFollowing ? "Stop following cursor" : "Follow cursor", #selector(toggleFollow))
        add(pet.isSleeping ? "Wake up" : "Sleep", #selector(toggleSleep))
        add("Bottom Walk", #selector(bottomWalk))
        add("Work Mode", #selector(workMode))
        menu.addItem(.separator())
        add(pet.isFocusing ? "End Pomodoro" : "Start Pomodoro (25 + 5)", #selector(toggleFocus))
        add("Say hello", #selector(hello))
        menu.addItem(.separator())
        add("Reset room position", #selector(resetRoom))
        add(companion.isDiaryVisible ? "Hide Mycoto's diary" : "Mycoto's diary", #selector(toggleDiary))
        add("Today on the desk", #selector(showToday))
        add("Mycoto's shelf", #selector(showShelf))
        add(companion.isOverlayVisible ? "Hide context overlay" : "Show context overlay", #selector(toggleOverlay))
        menu.addItem(.separator())
        add("Quit Mycoto", #selector(quit))
    }
    private func add(_ title: String, _ action: Selector) { let item = NSMenuItem(title: title, action: action, keyEquivalent: ""); item.target = self; menu.addItem(item) }
    @objc private func toggleSummon() { companion.toggleSummon() }
    @objc private func toggleMovement() { companion.applyOutFront { self.pet.toggleMovement() } }
    @objc private func chat() { companion.openChat() }
    @objc private func settings() { companion.applyOutFront { self.pet.openSettings() } }
    @objc private func toggleFollow() { companion.applyOutFront { self.pet.toggleFollow() } }
    @objc private func toggleSleep() { companion.applyOutFront { self.pet.toggleSleep() } }
    @objc private func bottomWalk() { companion.applyOutFront { self.pet.setMode(.bottom) } }
    @objc private func workMode() { companion.applyOutFront { self.pet.setMode(.work) } }
    @objc private func toggleFocus() { companion.toggleFocus() }
    @objc private func hello() { companion.applyOutFront { self.pet.speak("hi shirley ♡") } }
    @objc private func resetRoom() { room.resetPosition() }
    @objc private func toggleDiary() { companion.toggleDiary() }
    @objc private func showToday() { companion.showToday() }
    @objc private func showShelf() { companion.showCollection() }
    @objc private func toggleOverlay() { companion.toggleOverlay() }
    @objc private func quit() { NSApp.terminate(nil) }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()


extension PetController: ChatSurface, ThinkingRemovable {
    func mycotoSays(_ text: String) { appendChat(role: "mycoto", text: text) }
    func offerChips(_ chips: [(id: String, label: String)]) { phone.showChips(chips) }
    func clearChips() { phone.clearChips() }
    func setTypingHint(_ text: String) { phone.setPlaceholder(text) }
    func removeThinking() { removeThinkingLine() }
}
