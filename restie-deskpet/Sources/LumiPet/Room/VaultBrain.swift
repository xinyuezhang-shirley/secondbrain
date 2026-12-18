import Foundation

/// Local vault memory. Reads the whole Obsidian vault on this Mac, infers
/// interests from titles, folders, and links, and never sends note bodies out.
final class VaultBrain {
    static let shared = VaultBrain()

    enum Phase {
        case idle, scanning, teaser, asking, ack
    }

    var onChange: (() -> Void)?

    private(set) var phase: Phase = .idle
    private(set) var book = MemoryBook.load()
    private var pendingId: String?
    private var ackUntil = Date.distantPast
    private var askedThisSession = false

    var statusOverride: String? {
        switch phase {
        case .scanning:
            return "Mycoto is reading your notebooks. Quietly, on this Mac."
        case .teaser:
            return "Mycoto found your notebooks. She has a guess."
        case .asking:
            return pending?.talk
        case .ack:
            return book.ackLine
        case .idle:
            return nil
        }
    }

    var talkChoices: [(id: String, label: String)] {
        guard phase == .asking else { return [] }
        return [
            ("yes", "that's me"),
            ("no", "not like that"),
            ("later", "later")
        ]
    }

    func approvedLabels() -> [String] {
        book.interests.filter { $0.status == .approved }.map(\.label)
    }

    func approvedKinds() -> [String] {
        book.interests.filter { $0.status == .approved }.map(\.kind)
    }

    func approves(_ kind: String) -> Bool {
        book.interests.contains { $0.kind == kind && $0.status == .approved }
    }

    func hobbyActivity() -> String? {
        if let hobby = HobbyBook.shared.stale() ?? HobbyBook.shared.hobbies.randomElement() {
            return ShirleyDay.activity(for: hobby, hour: Double(Calendar.current.component(.hour, from: Date())))
        }
        let map = [
            "writing": "read_shelf",
            "characters": "read_shelf",
            "drawing": "sketch",
            "films": "sit_think",
            "travel": "look_window"
        ]
        return approvedKinds().compactMap { map[$0] }.randomElement()
    }

    func unreadLetter() -> MycotoLetter? {
        book.letters.last(where: { $0.unread && $0.needsReply })
    }

    func unreadReply() -> MycotoLetter? { unreadLetter() }

    func leaveLetter(_ body: String, kind: String = "note", claim: String? = nil, phrase: String? = nil) {
        let letter = MycotoLetter(
            id: UUID().uuidString,
            at: Date().timeIntervalSince1970,
            body: body,
            unread: true,
            kind: kind,
            claim: claim,
            phrase: phrase
        )
        book.letters.append(letter)
        if book.letters.count > 20 { book.letters.removeFirst(book.letters.count - 20) }
        book.save()
        notify()
    }

    func keepAssumption(_ draft: AssumptionDraft, approved: Bool) {
        let item = AssumptionMemory(
            id: UUID().uuidString,
            claim: draft.claim,
            phrase: draft.phrase,
            status: approved ? .approved : .rejected,
            askedAt: Date().timeIntervalSince1970
        )
        book.assumptions.append(item)
        if book.assumptions.count > 30 { book.assumptions.removeFirst(book.assumptions.count - 30) }
        book.save()
    }

    func markLetterRead(_ id: String? = nil) {
        var changed = false
        if let id, let i = book.letters.firstIndex(where: { $0.id == id }) {
            book.letters[i].unread = false
            changed = true
            let dump = book.letters[i].kind == "assumption" || AssumptionDraft.looksLikeDump(book.letters[i].body)
            if dump {
                for j in book.letters.indices where book.letters[j].unread
                    && (book.letters[j].kind == "assumption" || AssumptionDraft.looksLikeDump(book.letters[j].body)) {
                    book.letters[j].unread = false
                }
            }
        } else if let i = book.letters.lastIndex(where: { $0.unread }) {
            book.letters[i].unread = false
            changed = true
        }
        if changed {
            book.save()
            notify()
        }
    }

    func offerStuckMail(world: LifeWorld) {
        if SecondBrainLink.available { return }
        guard StuckSense.isStuck(world) else { return }
        if unreadReply() != nil { return }
        let day = LifeMemory.dayStamp(world.now)
        if book.letters.contains(where: {
            ($0.kind == "assumption" || AssumptionDraft.looksLikeDump($0.body))
                && LifeMemory.dayStamp(Date(timeIntervalSince1970: $0.at)) == day
        }) {
            return
        }
        // Only a guess she has not tried yet. Agreed or rejected guesses never come back.
        guard let fresh = AssumptionDraft.untried(kind: StuckSense.kind(world), world: world) else { return }
        let draft = fresh.draft
        MycotoMind.shared.noteAsked("guess:\(draft.phrase.lowercased())", "is it \"\(draft.phrase)\"?")
        leaveLetter(draft.mailLine, kind: "assumption", claim: draft.claim, phrase: draft.phrase)
    }

    func offerWorkMail(world: LifeWorld) {
        if unreadReply() != nil { return }
        let day = LifeMemory.dayStamp(world.now)
        if book.letters.contains(where: {
            ($0.kind == "work" || $0.kind == "shrink") && LifeMemory.dayStamp(Date(timeIntervalSince1970: $0.at)) == day
        }) {
            return
        }
        guard let hobby = HobbyBook.shared.needsWorkAsk() else { return }
        // Ask when she has actually answered "yes" before; otherwise evenings.
        if let best = MycotoMind.shared.bestAskHour(hobby.id) {
            guard abs(Int(world.hour) - best) <= 1 else { return }
        } else {
            let neverTold = !HobbyBook.shared.hobbies.contains { $0.lastWorked != nil }
            guard world.hour >= 17 || neverTold else { return }
        }
        HobbyBook.shared.markAsked(hobby.id)
        if MycotoMind.shared.notYetStreak(hobby.id) >= 2 {
            // Two "not yet"s: stop asking the same thing. Shrink the next bit instead.
            let smaller = PlanGoals.smaller(for: hobby)
            MycotoMind.shared.noteAsked("next:\(hobby.id)", "make \(hobby.name)'s next bit smaller?")
            leaveLetter(
                "\(hobby.name) keeps being \"not yet\". that's on me, I made the next bit too big. smaller: \(smaller)?",
                kind: "shrink",
                claim: hobby.id,
                phrase: hobby.name
            )
            return
        }
        MycotoMind.shared.noteAsked("work:\(hobby.id)", "when did you last touch \(hobby.name)?")
        leaveLetter(HobbyBook.shared.workAskLine(hobby), kind: "work", claim: hobby.id, phrase: hobby.name)
    }

    func offerLearnMail() {
        if SecondBrainLink.available { return }
        if unreadReply() != nil { return }
        guard let next = book.nextInferred() else { return }
        if book.letters.contains(where: { $0.kind == "learn" && $0.claim == next.id }) { return }
        leaveLetter(
            "I think \(next.label) is part of you. \(next.talk) That's me if I'm close.",
            kind: "learn",
            claim: next.id,
            phrase: next.label
        )
    }

    func prepareLearn(_ id: String) -> InterestMemory? {
        pendingId = id
        return book.interests.first { $0.id == id }
    }

    func dismissLearnMail() {
        var changed = false
        for i in book.letters.indices where book.letters[i].unread && book.letters[i].kind == "learn" {
            book.letters[i].unread = false
            changed = true
        }
        if changed { book.save(); notify() }
    }

    func rewriteWorkAsk() {
        var changed = false
        for i in book.letters.indices where book.letters[i].unread && (book.letters[i].kind == "work") {
            if book.letters[i].kind == "work", let id = book.letters[i].claim, let hobby = HobbyBook.shared.byId(id) {
                let next = HobbyBook.shared.workAskLine(hobby)
                if book.letters[i].body != next {
                    book.letters[i].body = next
                    changed = true
                }
            }
        }
        if changed { book.save() }
    }

    func dismissLifeMail() {
        var changed = false
        for i in book.letters.indices where book.letters[i].unread && !book.letters[i].needsReply {
            book.letters[i].unread = false
            changed = true
        }
        if changed { book.save() }
    }

    func start() {
        if SecondBrainLink.available { phase = .idle; notify(); return }
        book = MemoryBook.load()
        dismissLifeMail()
        dismissLearnMail()
        rewriteWorkAsk()
        phase = .scanning
        notify()
        DispatchQueue.global(qos: .utility).async { [weak self] in
            let scanned = VaultScanner.scan(existing: self?.book)
            DispatchQueue.main.async {
                self?.applyScan(scanned)
            }
        }
    }

    func consider(awake: Bool) {
        if phase == .ack, Date() > ackUntil {
            phase = .idle
            book.ackLine = nil
            notify()
        }
        guard awake else { return }
        if phase == .scanning { return }
    }

    func yield() {
        if phase == .teaser || phase == .asking {
            phase = .idle
            pendingId = nil
            notify()
        }
    }

    @discardableResult
    func revealTalk() -> Bool {
        if phase == .teaser || (phase == .idle && book.nextInferred() != nil) {
            beginQuestion()
            return true
        }
        return phase == .asking
    }

    func answer(_ id: String) {
        guard let interest = pending else { return }
        switch id {
        case "yes":
            book.setStatus(interest.id, .approved)
            book.ackLine = "Okay. I'll keep \(interest.label)."
            CollectionObject.write(interest)
            InterestsNote.sync(book: book)
            HobbyBook.shared.learn(interest.label, source: .vault)
            PlanGoals.refresh()
            leaveLetter("I put \(interest.objectName) on the shelf. \(interest.label).", kind: "life")
        case "no":
            book.setStatus(interest.id, .rejected)
            book.ackLine = "Alright. I will leave that alone."
            InterestsNote.sync(book: book)
        default:
            book.setStatus(interest.id, .later)
            book.ackLine = "Later is fine."
        }
        book.save()
        pendingId = nil
        askedThisSession = true
        phase = .ack
        ackUntil = Date().addingTimeInterval(7)
        notify()
    }

    private var pending: InterestMemory? {
        book.interests.first { $0.id == pendingId } ?? book.nextInferred()
    }

    private func beginQuestion() {
        guard let next = book.nextInferred() else {
            phase = .idle
            notify()
            return
        }
        pendingId = next.id
        phase = .asking
        askedThisSession = true
        notify()
    }

    private func applyScan(_ scanned: MemoryBook) {
        if SecondBrainLink.available { phase = .idle; notify(); return }
        book = scanned
        book.save()
        InterestsNote.syncGuesses(book: book)
        PlanGoals.refresh()
        phase = .idle
        notify()
    }

    private func notify() { onChange?() }
}

struct MycotoLetter: Codable {
    enum CodingKeys: String, CodingKey {
        case id, at, body, unread, kind, claim, phrase
    }

    var id: String
    var at: TimeInterval
    var body: String
    var unread: Bool
    var kind: String
    var claim: String?
    var phrase: String?

    var needsReply: Bool {
        kind == "assumption" || kind == "learn" || kind == "skip" || kind == "work" || kind == "shrink"
            || AssumptionDraft.looksLikeDump(body)
    }

    init(id: String, at: TimeInterval, body: String, unread: Bool, kind: String = "note", claim: String? = nil, phrase: String? = nil) {
        self.id = id
        self.at = at
        self.body = body
        self.unread = unread
        self.kind = kind
        self.claim = claim
        self.phrase = phrase
    }

    init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        id = try box.decode(String.self, forKey: .id)
        at = try box.decode(TimeInterval.self, forKey: .at)
        body = try box.decode(String.self, forKey: .body)
        unread = try box.decode(Bool.self, forKey: .unread)
        kind = try box.decodeIfPresent(String.self, forKey: .kind) ?? "note"
        claim = try box.decodeIfPresent(String.self, forKey: .claim)
        phrase = try box.decodeIfPresent(String.self, forKey: .phrase)
    }
}

struct MemoryBook: Codable {
    var vaultPath = ""
    var scannedAt: TimeInterval = 0
    var noteCount = 0
    var interests: [InterestMemory] = []
    var letters: [MycotoLetter] = []
    var assumptions: [AssumptionMemory] = []
    var ackLine: String?

    enum CodingKeys: String, CodingKey {
        case vaultPath, scannedAt, noteCount, interests, letters, assumptions, ackLine
    }

    init() {}

    init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        vaultPath = try box.decodeIfPresent(String.self, forKey: .vaultPath) ?? ""
        scannedAt = try box.decodeIfPresent(TimeInterval.self, forKey: .scannedAt) ?? 0
        noteCount = try box.decodeIfPresent(Int.self, forKey: .noteCount) ?? 0
        interests = try box.decodeIfPresent([InterestMemory].self, forKey: .interests) ?? []
        letters = try box.decodeIfPresent([MycotoLetter].self, forKey: .letters) ?? []
        assumptions = try box.decodeIfPresent([AssumptionMemory].self, forKey: .assumptions) ?? []
        ackLine = try box.decodeIfPresent(String.self, forKey: .ackLine)
    }

    static func load() -> MemoryBook {
        guard let data = try? Data(contentsOf: MycotoPaths.vaultMemory) else { return MemoryBook() }
        if let book = try? JSONDecoder().decode(MemoryBook.self, from: data) { return book }
        return MemoryBook()
    }

    func save() {
        var stored = self
        stored.ackLine = nil
        if let data = try? JSONEncoder().encode(stored) {
            try? data.write(to: MycotoPaths.vaultMemory, options: .atomic)
        }
    }

    /// "later" means later: a guess she put off waits five days before it comes back.
    func nextInferred() -> InterestMemory? {
        let now = Date().timeIntervalSince1970
        return interests.first {
            $0.status == .inferred || ($0.status == .later && now - ($0.askedAt ?? 0) > 5 * 86400)
        }
    }

    mutating func setStatus(_ id: String, _ status: InterestStatus) {
        if let i = interests.firstIndex(where: { $0.id == id }) {
            interests[i].status = status
            interests[i].askedAt = Date().timeIntervalSince1970
        }
    }
}

enum InterestStatus: String, Codable {
    case inferred, approved, rejected, later
}

struct InterestMemory: Codable {
    var id: String
    var label: String
    var kind: String
    var why: String
    var talk: String
    var objectName: String
    var evidence: [String]
    var noteCount: Int
    var status: InterestStatus
    var askedAt: TimeInterval?
}

struct VaultNote {
    var path: String
    var title: String
    var folder: String
    var links: [String]
}

enum VaultLocator {
    static func openVault() -> URL? {
        if let saved = UserDefaults.standard.string(forKey: "mycoto.vaultPath"),
           FileManager.default.fileExists(atPath: saved) {
            return URL(fileURLWithPath: saved)
        }
        let settings = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/obsidian/obsidian.json")
        guard let data = try? Data(contentsOf: settings),
              let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let vaults = root["vaults"] as? [String: [String: Any]] else { return nil }
        var fallback: URL?
        for (_, info) in vaults {
            guard let path = info["path"] as? String else { continue }
            let url = URL(fileURLWithPath: path)
            guard FileManager.default.fileExists(atPath: url.path) else { continue }
            if info["open"] as? Bool == true { return url }
            fallback = url
        }
        return fallback
    }
}

enum VaultScanner {
    private static let skipDirs: Set<String> = [
        ".obsidian", ".trash", ".smart-env", ".agents", ".copilot",
        "attachments", "archive", "records", "templates", "copilot"
    ]
    private static let skipTitle = ["password", "fidelity", "chase", "bank login", "account nusolar"]

    static func scan(existing: MemoryBook?) -> MemoryBook {
        var book = existing ?? MemoryBook()
        guard let vault = VaultLocator.openVault() else { return book }
        UserDefaults.standard.set(vault.path, forKey: "mycoto.vaultPath")
        let notes = collect(from: vault)
        book.vaultPath = vault.path
        book.scannedAt = Date().timeIntervalSince1970
        book.noteCount = notes.count
        let inferred = InterestInferrer.infer(from: notes)
        book.interests = merge(old: book.interests, new: inferred)
        return book
    }

    private static func merge(old: [InterestMemory], new: [InterestMemory]) -> [InterestMemory] {
        let prior = Dictionary(uniqueKeysWithValues: old.map { ($0.id, $0) })
        return new.map { fresh in
            var item = fresh
            if let kept = prior[fresh.id] {
                item.status = kept.status
                item.askedAt = kept.askedAt
            }
            return item
        }
    }

    private static func collect(from vault: URL) -> [VaultNote] {
        let fm = FileManager.default
        guard let walker = fm.enumerator(
            at: vault,
            includingPropertiesForKeys: [.isRegularFileKey],
            options: [.skipsHiddenFiles]
        ) else { return [] }
        var notes: [VaultNote] = []
        while let url = walker.nextObject() as? URL {
            if url.hasDirectoryPath {
                if skipDirs.contains(url.lastPathComponent.lowercased()) {
                    walker.skipDescendants()
                }
                continue
            }
            guard url.pathExtension.lowercased() == "md" else { continue }
            let rel = url.path.replacingOccurrences(of: vault.path + "/", with: "")
            let parts = rel.split(separator: "/").map(String.init)
            if parts.contains(where: { skipDirs.contains($0.lowercased()) }) { continue }
            let title = url.deletingPathExtension().lastPathComponent
            if skipTitle.contains(where: { title.lowercased().contains($0) }) { continue }
            guard let text = try? String(contentsOf: url, encoding: .utf8) else { continue }
            let folder = parts.dropLast().joined(separator: "/")
            notes.append(VaultNote(
                path: rel,
                title: title,
                folder: folder,
                links: wikilinks(in: text)
            ))
        }
        return notes
    }

    private static func wikilinks(in text: String) -> [String] {
        var found: [String] = []
        var rest = text[...]
        while let start = rest.range(of: "[[") {
            rest = rest[start.upperBound...]
            guard let end = rest.range(of: "]]") else { break }
            var name = String(rest[rest.startIndex..<end.lowerBound])
            if let pipe = name.firstIndex(of: "|") { name = String(name[..<pipe]) }
            if let hash = name.firstIndex(of: "#") { name = String(name[..<hash]) }
            name = name.split(separator: "/").last.map(String.init) ?? name
            if !name.isEmpty { found.append(name.trimmingCharacters(in: .whitespaces)) }
            rest = rest[end.upperBound...]
        }
        return found
    }
}

enum InterestInferrer {
    private struct Seed {
        var id: String
        var label: String
        var kind: String
        var objectName: String
        var talk: String
        var folders: [String]
        var titles: [String]
        var links: [String]
        var minimum: Int
    }

    private static let seeds: [Seed] = [
        Seed(
            id: "writing",
            label: "the poems",
            kind: "writing",
            objectName: "a little stack of poems",
            talk: "I think the poems are not a pile. I think they're where you sit with becoming. Is that closer?",
            folders: ["writing and poems", "creative/writing"],
            titles: ["poem", "诗"],
            links: ["writing home"],
            minimum: 4
        ),
        Seed(
            id: "characters",
            label: "the characters",
            kind: "characters",
            objectName: "character notes",
            talk: "I think the characters are not a side project. I think you use them to try on a self. Is that it?",
            folders: ["/ocs", "creative/ocs"],
            titles: ["oc plot", "ioakun", "季载觅生", "starrism", "mycoto"],
            links: ["oc plot", "ioakun", "季载觅生", "mycoto", "starrism"],
            minimum: 3
        ),
        Seed(
            id: "films",
            label: "films and stories",
            kind: "films",
            objectName: "a movie ticket stub",
            talk: "I think you watch, then you have to understand it enough to write. That might be why a show is easier than a paper. Is that you?",
            folders: ["长评", "library", "media plans"],
            titles: ["影评", "剧评", "小说评", "watch", "movie", "book"],
            links: ["library home", "2026 影评-剧评-小说评"],
            minimum: 3
        ),
        Seed(
            id: "drawing",
            label: "drawing",
            kind: "drawing",
            objectName: "a tiny sketchbook",
            talk: "I think drawing is locking in that does not ask you to explain. Is that why it stays?",
            folders: ["drawings"],
            titles: ["drawing", "sketch"],
            links: [],
            minimum: 2
        ),
        Seed(
            id: "travel",
            label: "travel",
            kind: "travel",
            objectName: "a paper plane",
            talk: "I think travel is on the list because it is a future where you are not supposed to be productive. Is that it?",
            folders: ["travel"],
            titles: ["japan", "itinerary", "trip"],
            links: [],
            minimum: 1
        )
    ]

    static func infer(from notes: [VaultNote]) -> [InterestMemory] {
        seeds.compactMap { seed in
            let hits = notes.filter { matches(seed, note: $0) && !isIndex($0) }
            guard hits.count >= seed.minimum else { return nil }
            let evidence = Array(hits.prefix(5).map(\.title))
            return InterestMemory(
                id: seed.id,
                label: seed.label,
                kind: seed.kind,
                why: "\(hits.count) notes, like \(evidence.prefix(2).joined(separator: ", "))",
                talk: seed.talk,
                objectName: seed.objectName,
                evidence: evidence,
                noteCount: hits.count,
                status: .inferred
            )
        }
        .sorted { $0.noteCount > $1.noteCount }
    }

    private static func matches(_ seed: Seed, note: VaultNote) -> Bool {
        let folder = note.folder.lowercased()
        let title = note.title.lowercased()
        if seed.folders.contains(where: { folder.contains($0) }) { return true }
        if seed.titles.contains(where: { title.contains($0) }) { return true }
        let links = note.links.map { $0.lowercased() }
        if seed.links.contains(where: { hint in links.contains(where: { $0.contains(hint) }) }) {
            return true
        }
        return false
    }

    private static func isIndex(_ note: VaultNote) -> Bool {
        let title = note.title.lowercased()
        if title == "home" || title.hasSuffix(" home") || title == "interests" { return true }
        if title.contains("vault improvement") || title.contains("style guide") { return true }
        if title.contains("create a note") || title.contains("how to add") { return true }
        if note.folder == "Home" || note.folder.hasPrefix("Home/") { return true }
        return false
    }
}

enum CollectionObject {
    static func write(_ interest: InterestMemory) {
        MycotoPaths.seedShelf()
        let dir = MycotoPaths.shelf.appendingPathComponent("interests", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent("\(interest.id).txt")
        let text = """
        \(interest.objectName)

        Mycoto is keeping \(interest.label).
        \(interest.why).

        She asked. Shirley said that's me.
        """
        try? text.write(to: url, atomically: true, encoding: .utf8)
    }
}

enum InterestsNote {
    private static let confirmedStart = "<!-- mycoto:confirmed -->"
    private static let confirmedEnd = "<!-- /mycoto:confirmed -->"
    private static let guessStart = "<!-- mycoto:guessing -->"
    private static let guessEnd = "<!-- /mycoto:guessing -->"

    static func sync(book: MemoryBook) {
        guard let url = url(for: book) else { return }
        var text = (try? String(contentsOf: url, encoding: .utf8)) ?? template
        let confirmed = book.interests.filter { $0.status == .approved }
        let guesses = book.interests.filter { $0.status == .inferred || $0.status == .later }
        text = replace(in: text, start: confirmedStart, end: confirmedEnd, body: bullets(confirmed, empty: "_Nothing confirmed yet._"))
        text = replace(in: text, start: guessStart, end: guessEnd, body: bullets(guesses, empty: "_No open guesses._"))
        try? text.write(to: url, atomically: true, encoding: .utf8)
    }

    static func syncGuesses(book: MemoryBook) {
        sync(book: book)
    }

    private static func url(for book: MemoryBook) -> URL? {
        let root: URL
        if !book.vaultPath.isEmpty {
            root = URL(fileURLWithPath: book.vaultPath)
        } else if let found = VaultLocator.openVault() {
            root = found
        } else {
            return nil
        }
        let home = root.appendingPathComponent("Home", isDirectory: true)
        try? FileManager.default.createDirectory(at: home, withIntermediateDirectories: true)
        return home.appendingPathComponent("Interests.md")
    }

    private static func bullets(_ items: [InterestMemory], empty: String) -> String {
        if items.isEmpty { return empty + "\n" }
        return items.map { "- \($0.label) — \($0.why)" }.joined(separator: "\n") + "\n"
    }

    private static func replace(in text: String, start: String, end: String, body: String) -> String {
        guard let a = text.range(of: start), let b = text.range(of: end), a.upperBound <= b.lowerBound else {
            return text
        }
        return String(text[..<a.upperBound]) + "\n" + body + String(text[b.lowerBound...])
    }

    static let template = """
    ---
    type: index
    ---
    # Interests

    This is the hobby map. Notes can stay where they already live. Add a line when something matters, or confirm it when Mycoto asks in her room.

    Mycoto reads the whole vault locally on this Mac. She does not send notebooks to the internet. Archive, records, and attachments stay out of her index.

    ## Confirmed

    \(confirmedStart)
    _Nothing confirmed yet._
    \(confirmedEnd)

    ## Mycoto is guessing

    \(guessStart)
    _She has not looked yet._
    \(guessEnd)

    ## How to add one

    Put a line under Confirmed, or tap **that's me** when she asks. You do not need a new folder.

    ## This year, by hobby

    Optional. One line each:

    `- name — yearly goal — next tiny step`

    Mycoto also reads the annual plan even if you leave this blank.

    <!-- mycoto:steps -->
    <!-- /mycoto:steps -->

    [[Home]]
    """
}
