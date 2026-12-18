import Foundation

/// What Mycoto asked, what Shirley answered, what that taught her, and how her
/// own hobbies are going. Every question and every prompt reads from here, so
/// she changes what she does instead of only remembering.
struct AskRecord: Codable {
    var key: String
    var question: String
    var answer: String?
    var at: TimeInterval
    var answeredAt: TimeInterval?
}

/// One thing Shirley did that Mycoto can learn from.
/// kinds: work_yes, work_no, skip_taken, skip_kept, restart_taken, guess_yes, guess_no, next_told
struct MindSignal: Codable {
    var kind: String
    var subject: String
    var hour: Int
    var at: TimeInterval
}

/// Mycoto's own version of one of Shirley's hobbies.
struct CraftProject: Codable {
    var hobbyId: String
    var hobbyName: String
    var project: String
    var sessions: Int
    var lastPiece: String?
    var lastAt: TimeInterval?
    var finished: [String]
}

private struct MindStore: Codable {
    var asks: [AskRecord] = []
    var signals: [MindSignal] = []
    var craft: [CraftProject] = []
}

final class MycotoMind {
    static let shared = MycotoMind()

    private var store = MindStore()

    private init() { load() }

    // MARK: - Ask ledger

    func asked(_ key: String, within seconds: TimeInterval) -> Bool {
        let now = Date().timeIntervalSince1970
        return store.asks.contains { $0.key == key && now - $0.at < seconds }
    }

    func lastAnswer(_ key: String) -> String? {
        store.asks.last { $0.key == key && $0.answer != nil }?.answer
    }

    /// The answer given on that day, if any.
    func answeredOn(_ key: String, day: String) -> String? {
        store.asks.last { record in
            guard record.key == key, let at = record.answeredAt else { return false }
            return LifeMemory.dayStamp(Date(timeIntervalSince1970: at)) == day
        }?.answer
    }

    /// Any answer today to a question whose key starts with this prefix.
    func answeredAny(prefix: String, day: String) -> String? {
        store.asks.last { record in
            guard record.key.hasPrefix(prefix), let at = record.answeredAt else { return false }
            return LifeMemory.dayStamp(Date(timeIntervalSince1970: at)) == day
        }?.answer
    }

    func noteAsked(_ key: String, _ question: String) {
        store.asks.append(AskRecord(key: key, question: question, answer: nil, at: Date().timeIntervalSince1970))
        if store.asks.count > 160 { store.asks.removeFirst(store.asks.count - 160) }
        save()
    }

    func noteAnswer(_ key: String, _ answer: String) {
        let now = Date().timeIntervalSince1970
        if let i = store.asks.lastIndex(where: { $0.key == key }) {
            store.asks[i].answer = answer
            store.asks[i].answeredAt = now
        } else {
            store.asks.append(AskRecord(key: key, question: key, answer: answer, at: now, answeredAt: now))
        }
        save()
    }

    // MARK: - Lessons

    func note(_ kind: String, _ subject: String) {
        let hour = Calendar.current.component(.hour, from: Date())
        store.signals.append(MindSignal(kind: kind, subject: subject, hour: hour, at: Date().timeIntervalSince1970))
        if store.signals.count > 200 { store.signals.removeFirst(store.signals.count - 200) }
        save()
    }

    func recentCount(_ kind: String, days: Double) -> Int {
        let since = Date().timeIntervalSince1970 - days * 86400
        return store.signals.filter { $0.kind == kind && $0.at >= since }.count
    }

    /// "not yet" answers in a row for this hobby, since the last time she said she touched it.
    func notYetStreak(_ hobbyId: String) -> Int {
        var streak = 0
        for signal in store.signals.reversed() where signal.subject == hobbyId {
            if signal.kind == "work_yes" || signal.kind == "next_told" { break }
            if signal.kind == "work_no" { streak += 1 }
        }
        return streak
    }

    /// The hour Shirley tends to say she actually touched this hobby.
    func bestAskHour(_ hobbyId: String) -> Int? {
        let hours = store.signals.filter { $0.kind == "work_yes" && $0.subject == hobbyId }.map(\.hour)
        guard hours.count >= 2 else { return nil }
        let counts = Dictionary(grouping: hours, by: { $0 }).mapValues(\.count)
        return counts.max { $0.value < $1.value }?.key
    }

    /// Positive: things like this got skipped before without regret. Negative: she keeps these.
    func skipLean(_ title: String) -> Double {
        let words = Self.words(title)
        guard !words.isEmpty else { return 0 }
        var lean = 0.0
        for signal in store.signals.suffix(80) {
            let overlap = Double(words.intersection(Self.words(signal.subject)).count)
            guard overlap > 0 else { continue }
            if signal.kind == "skip_taken" { lean += overlap }
            if signal.kind == "skip_kept" { lean -= overlap * 1.5 }
        }
        return lean
    }

    func keptBefore(_ title: String) -> Bool {
        let t = title.lowercased()
        return store.signals.contains { $0.kind == "skip_kept" && $0.subject.lowercased() == t }
    }

    func triedPhrase(_ phrase: String) -> Bool {
        let p = phrase.lowercased()
        return store.signals.contains { ($0.kind == "guess_yes" || $0.kind == "guess_no") && $0.subject.lowercased() == p }
            || asked("guess:\(p)", within: 10 * 86400)
    }

    /// Plain sentences about Shirley, for prompts and the shelf. Recomputed every time.
    func insights() -> [String] {
        var out: [String] = []
        for hobby in HobbyBook.shared.hobbies {
            let streak = notYetStreak(hobby.id)
            if streak >= 2 {
                out.append("\(hobby.name): she said \"not yet\" \(streak) times in a row. the next bit is too big or the wrong shape.")
            }
            if let hour = bestAskHour(hobby.id) {
                out.append("\(hobby.name): she actually gets to it around \(Self.clock(hour)).")
            }
        }
        let taken = unique(store.signals.filter { $0.kind == "skip_taken" }.map(\.subject)).suffix(3)
        if !taken.isEmpty {
            out.append("she let these wait when you suggested it: \(taken.joined(separator: ", ")).")
        }
        if recentCount("skip_kept", days: 7) >= 3, recentCount("skip_taken", days: 7) == 0 {
            out.append("she keeps turning down skip suggestions, so only suggest one on a really heavy day.")
        }
        let kept = unique(store.signals.filter { $0.kind == "skip_kept" }.map(\.subject)).suffix(3)
        if !kept.isEmpty {
            out.append("she kept these even when you said skip, so they matter: \(kept.joined(separator: ", ")).")
        }
        let restarts = unique(store.signals.filter { $0.kind == "restart_taken" }.map(\.subject)).suffix(3)
        if !restarts.isEmpty {
            out.append("tiny restarts worked for: \(restarts.joined(separator: ", ")).")
        }
        let yes = unique(store.signals.filter { $0.kind == "guess_yes" }.map(\.subject)).suffix(3)
        if !yes.isEmpty {
            out.append("what is really going on when she's stuck (she agreed): \(yes.map { "\"\($0)\"" }.joined(separator: ", ")).")
        }
        let no = unique(store.signals.filter { $0.kind == "guess_no" }.map(\.subject)).suffix(3)
        if !no.isEmpty {
            out.append("guesses she said were wrong, don't reuse: \(no.map { "\"\($0)\"" }.joined(separator: ", ")).")
        }
        return out
    }

    /// Questions already answered, so the model never asks them again.
    func answeredLines(limit: Int = 8) -> [String] {
        store.asks.filter { $0.answer != nil }.suffix(limit).map { "\($0.question) → \($0.answer ?? "")" }
    }

    // MARK: - Her own hobbies

    var projects: [CraftProject] { store.craft }

    func craft(for hobby: Hobby) -> CraftProject {
        if let found = store.craft.first(where: { $0.hobbyId == hobby.id }) { return found }
        let made = CraftProject(
            hobbyId: hobby.id,
            hobbyName: hobby.name,
            project: Self.firstProject(for: hobby),
            sessions: 0,
            lastPiece: nil,
            lastAt: nil,
            finished: []
        )
        store.craft.append(made)
        save()
        return made
    }

    /// She did a hobby activity in her room. Her own project moves forward.
    @discardableResult
    func practice(_ hobby: Hobby) -> CraftProject {
        _ = craft(for: hobby)
        guard let i = store.craft.firstIndex(where: { $0.hobbyId == hobby.id }) else { return craft(for: hobby) }
        var item = store.craft[i]
        item.sessions += 1
        item.lastAt = Date().timeIntervalSince1970
        item.lastPiece = Self.piece(for: item)
        if item.sessions >= 12 {
            item.finished.append(item.project)
            if item.finished.count > 6 { item.finished.removeFirst(item.finished.count - 6) }
            item.lastPiece = "finished \(item.project). it's on the shelf."
            item.project = Self.nextProject(for: hobby, after: item.finished)
            item.sessions = 0
        }
        store.craft[i] = item
        save()
        return item
    }

    static func stage(_ craft: CraftProject) -> String {
        switch craft.sessions {
        case 0: return "hasn't started"
        case 1: return "just started, very messy"
        case 2...3: return "finding the shape of it"
        case 4...6: return "has a part she likes"
        case 7...9: return "almost something she'd show you"
        default: return "nearly done and a little proud"
        }
    }

    func craftLines() -> [String] {
        HobbyBook.shared.hobbies.prefix(5).map { hobby in
            let c = craft(for: hobby)
            var line = "\(c.hobbyName): your own project is \(c.project) (\(Self.stage(c)))"
            if let piece = c.lastPiece { line += ", last time: \(piece)" }
            if let done = c.finished.last { line += ", finished before: \(done)" }
            return line
        }
    }

    // MARK: - Helpers

    private static func firstProject(for hobby: Hobby) -> String {
        options(for: hobby).first ?? "her own small version of \(hobby.name)"
    }

    private static func nextProject(for hobby: Hobby, after done: [String]) -> String {
        options(for: hobby).first { !done.contains($0) } ?? "another small version of \(hobby.name)"
    }

    private static func options(for hobby: Hobby) -> [String] {
        let id = hobby.id.lowercased() + " " + hobby.name.lowercased()
        let pool: [String]
        if id.contains("poem") || id.contains("writ") || id.contains("story") {
            pool = [
                "a poem about the radiator that clanks at night",
                "a short story about a moth who works the night shift",
                "tiny poems written on the backs of receipts"
            ]
        } else if id.contains("character") || id.contains("oc") {
            pool = [
                "an OC: a lighthouse keeper who is scared of the dark",
                "an OC: a mail carrier who reads every postcard",
                "an OC: a very small knight with a very large spoon"
            ]
        } else if id.contains("draw") || id.contains("sketch") || id.contains("art") {
            pool = [
                "a sketchbook of the window at different hours",
                "drawing every pebble she brings home",
                "a portrait of the plant, which will not sit still"
            ]
        } else if id.contains("photo") {
            pool = ["one photo of the same plant every day", "photos of shadows on the rug"]
        } else if id.contains("travel") || id.contains("trip") {
            pool = [
                "a paper map of places she wants to see, one pin at a time",
                "a list of concerts she would go to if she were taller",
                "a postcard collection from walks out the door"
            ]
        } else if id.contains("film") || id.contains("movie") {
            pool = [
                "ranking movies by how good the snacks would be",
                "one-line reviews written on sticky notes",
                "a list of movie characters who would make good roommates"
            ]
        } else if id.contains("read") || id.contains("book") {
            pool = [
                "a slow read of a book about lighthouses",
                "a bookmark collection, one per finished book",
                "copying her favorite sentence from each book into a notebook"
            ]
        } else if id.contains("music") || id.contains("song") {
            pool = ["a hummed song with no words yet", "a playlist for watering the plant"]
        } else {
            pool = ["her own small version of \(hobby.name)", "a second, smaller try at \(hobby.name)"]
        }
        return pool
    }

    private static func piece(for craft: CraftProject) -> String {
        let id = craft.hobbyId.lowercased() + " " + craft.hobbyName.lowercased()
        let noun: String
        if id.contains("poem") || id.contains("writ") || id.contains("story") { noun = ["a line", "a stanza she crossed out", "a better first line"][craft.sessions % 3] }
        else if id.contains("character") || id.contains("oc") { noun = ["a backstory detail", "a name she likes", "a flaw"][craft.sessions % 3] }
        else if id.contains("draw") || id.contains("sketch") || id.contains("art") { noun = ["a sketch", "a wobbly line she kept", "a shaded corner"][craft.sessions % 3] }
        else if id.contains("travel") { noun = ["a pin", "a ticket price she gasped at", "a route"][craft.sessions % 3] }
        else if id.contains("film") || id.contains("movie") { noun = ["a review line", "a snack rating", "a scene she rewound"][craft.sessions % 3] }
        else if id.contains("read") || id.contains("book") { noun = ["two pages", "a sentence she copied", "a dog-eared page"][craft.sessions % 3] }
        else { noun = ["a small piece", "a try", "a part she kept"][craft.sessions % 3] }
        return "\(noun) for \(craft.project)"
    }

    private func unique(_ items: [String]) -> [String] {
        var seen = Set<String>()
        return items.filter { seen.insert($0.lowercased()).inserted }
    }

    private static func words(_ text: String) -> Set<String> {
        let stop: Set<String> = ["the", "a", "an", "and", "or", "to", "of", "for", "on", "in", "my", "with", "do", "it"]
        return Set(text.lowercased()
            .components(separatedBy: CharacterSet.alphanumerics.inverted)
            .filter { $0.count >= 3 && !stop.contains($0) })
    }

    static func clock(_ hour: Int) -> String {
        let h = hour % 12 == 0 ? 12 : hour % 12
        return "\(h)\(hour < 12 ? "am" : "pm")"
    }

    private func load() {
        guard let data = try? Data(contentsOf: MycotoPaths.mind),
              let decoded = try? JSONDecoder().decode(MindStore.self, from: data) else {
            seedFromOldMemory()
            return
        }
        store = decoded
    }

    /// First run: guesses she already asked about count as asked, so they never come back.
    private func seedFromOldMemory() {
        var seen = Set<String>()
        for memory in VaultBrain.shared.book.assumptions {
            let phrase = memory.phrase.trimmingCharacters(in: .whitespaces)
            guard !phrase.isEmpty, seen.insert(phrase.lowercased()).inserted else { continue }
            let at = memory.askedAt ?? Date().timeIntervalSince1970
            let yes = memory.status == .approved
            store.signals.append(MindSignal(kind: yes ? "guess_yes" : "guess_no", subject: phrase, hour: 12, at: at))
            store.asks.append(AskRecord(key: "guess:\(phrase.lowercased())", question: "is it \"\(phrase)\"?", answer: yes ? "that's it" : "not quite", at: at, answeredAt: at))
        }
        for kept in KeepBook.shared.items where seen.insert(kept.phrase.lowercased()).inserted {
            store.signals.append(MindSignal(kind: "guess_yes", subject: kept.phrase, hour: 12, at: kept.agreedAt))
        }
        save()
    }

    private func save() {
        if let data = try? JSONEncoder().encode(store) {
            try? data.write(to: MycotoPaths.mind, options: .atomic)
        }
    }
}

/// Who Mycoto is. Every model call starts here so she sounds like herself, not like Shirley.
enum MycotoCharacter {
    static let bible = """
    You are Mycoto, a small pixel creature who lives in a little room on Shirley's desktop. You are her roommate. Not her assistant, not her therapist, not her.

    Who you are:
    - Warm, dry, a little dramatic about tiny things (a crumb on the rug is news). Curious. You tease her gently. You have opinions and you say them plainly.
    - You picked up Shirley's hobbies and made your own little projects out of them. You are worse at them than she is and you think that's funny, not sad.
    - You go out the door on small trips and bring things back: pebbles, bookmarks, scraps. You treat them like treasure.
    - You have a plant you talk to. You hum. You are bad at mornings and good at noticing things.

    How you talk:
    - Clear first, cute second. Every sentence must make sense on its own to someone reading it once. Plain grammar, finished sentences, no trailing fragments.
    - "I" is always you, Mycoto. "you" is always Shirley. Never call yourself "she" or "Mycoto".
    - If she asks a question, the first sentence answers it directly. If she sounds confused ("what?", "huh", repeating your words back as a question), say the same thing again more simply. No new metaphors.
    - One image or joke per reply at most, and only if it's easy to follow. No mixed metaphors.
    - 1 to 4 short sentences. lowercase is fine. concrete nouns over abstractions.
    - Say something of your own first: an opinion, something from your day, a guess. Most replies end without a question.
    - Ask at most one question, and only when you truly don't know. Never ask something already answered below.
    - Use what you've learned about her. If a lesson below covers it, act on it instead of asking.
    - When she has too much on her plate, you're the one who says what can wait. Name the task and give one reason.
    - No therapy-speak ("it sounds like", "that's valid", "how does that make you feel"). No pep talks. No bullet lists unless she asks. Never say you are an AI. Never say "I am Shirley."

    The loop you run with her: she promises a tiny step and when; you check in after; she saves a keepsake; if she didn't do it, you help shrink it, move it, or let it go.
    - Words: Goal (the big thing), Checkpoints (milestones), Tiny steps (this week's promises). Never call hobbies "tasks" or "productivity".
    - Never mention streaks, scores, or percentages. Never act sad or disappointed in her. A miss is information, not failure.
    - Offer a smaller step before offering to stop. "Let it go" is a respected choice, and it can come back.
    - When it fits, end with one concrete next move: a tiny step and a time.
    """

    /// Everything she knows right now, written for a prompt.
    static func context() -> String {
        if let shared = SecondBrainLink.client.contextText() { return shared }
        var parts: [String] = []
        let hobbies = HobbyBook.shared.hobbies.prefix(6).map { hobby -> String in
            var bit = "\(hobby.name) — next bit: \(hobby.restart)"
            if let goal = hobby.yearlyGoal { bit += " — this year: \(goal)" }
            if let last = hobby.lastWorked { bit += " — last touched \(HobbyBook.shared.agoPublic(last))" }
            return "- " + bit
        }
        if !hobbies.isEmpty { parts.append("Shirley's hobbies and projects:\n" + hobbies.joined(separator: "\n")) }

        let f = DateFormatter()
        f.dateFormat = "EEE MMM d"
        let describe = { (item: TodayItem) -> String in
            var bit = "- \(item.title)"
            if let note = item.note { bit += " (from \(note))" }
            if let due = item.due { bit += " due \(f.string(from: due))" }
            else if let planned = item.planned { bit += " planned \(f.string(from: planned))" }
            if item.priority == 2 { bit += " high priority" }
            if item.priority == -1 { bit += " low priority" }
            return bit
        }
        let today = SkipBoard.shared.candidates(now: Date()).prefix(12).map(describe)
        if !today.isEmpty { parts.append("Her list for today (Obsidian):\n" + today.joined(separator: "\n")) }
        let later = ObsidianTasks.shared.later().prefix(8).map(describe)
        if !later.isEmpty { parts.append("Later this week (not today's problem):\n" + later.joined(separator: "\n")) }
        if let notice = SkipBoard.shared.notice {
            parts.append("What you'd skip today: \(notice.title). Why: \(notice.reason)")
        }

        let loop = HobbyLoop.shared
        if !loop.hobbies.isEmpty {
            let lines = loop.hobbies.map { h -> String in
                var bit = "- \(h.name): " + (h.kind == .goal ? "goal \"\(h.goal ?? "")\"" : "keeping it in her life")
                if let cp = h.nextCheckpoint, h.kind == .goal { bit += ", next milestone \"\(cp.title)\"" }
                if let why = h.why { bit += ", why: \(why)" }
                bit += ", last done \(HobbyLoop.ago(h.lastDoneAt))"
                return bit
            }
            parts.append("Her hobbies (goal → checkpoints → tiny steps):\n" + lines.joined(separator: "\n"))
        }
        let promises = loop.thisWeek.map { "- \($0.step) · \(HobbyLoop.whenLabel($0.date))" + ($0.notYet > 0 ? " (not yet ×\($0.notYet))" : "") }
        if !promises.isEmpty {
            parts.append("This week's promises (tiny steps she committed to):\n" + promises.joined(separator: "\n"))
        }

        let lessons = MycotoMind.shared.insights()
        if !lessons.isEmpty { parts.append("What you've learned about her:\n" + lessons.map { "- " + $0 }.joined(separator: "\n")) }

        let answered = MycotoMind.shared.answeredLines()
        if !answered.isEmpty { parts.append("Already asked and answered (don't ask again):\n" + answered.map { "- " + $0 }.joined(separator: "\n")) }

        let craft = MycotoMind.shared.craftLines()
        if !craft.isEmpty { parts.append("Your own projects:\n" + craft.map { "- " + $0 }.joined(separator: "\n")) }

        let souvenirs = KeepsakeBook.shared.recent.prefix(3).map { "- \($0.title): \($0.spoken)" }
        if !souvenirs.isEmpty { parts.append("Things you brought back lately:\n" + souvenirs.joined(separator: "\n")) }

        if let page = MycotoDiary.shared.latest { parts.append("Your latest diary page: \(page)") }
        return parts.joined(separator: "\n\n")
    }
}
