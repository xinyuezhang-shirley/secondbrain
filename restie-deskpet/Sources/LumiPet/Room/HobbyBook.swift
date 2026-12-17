import AppKit
import Foundation

enum HobbySource: String, Codable {
    case told, vault, inferred
}

struct Hobby: Codable {
    var id: String
    var name: String
    var source: HobbySource
    var lastWorked: TimeInterval?
    var lastNoticed: TimeInterval?
    var lastApp: String?
    var stoppedNote: String?
    var restart: String
    var yearlyGoal: String?
    var askedWorkAt: TimeInterval?
    var nextTold: Bool
    var goalTold: Bool
    var stoppedTold: Bool

    enum CodingKeys: String, CodingKey {
        case id, name, source, lastWorked, lastNoticed, lastApp, stoppedNote, restart, yearlyGoal, askedWorkAt
        case nextTold, goalTold, stoppedTold
    }

    init(
        id: String,
        name: String,
        source: HobbySource,
        lastWorked: TimeInterval? = nil,
        lastNoticed: TimeInterval? = nil,
        lastApp: String? = nil,
        stoppedNote: String? = nil,
        restart: String,
        yearlyGoal: String? = nil,
        askedWorkAt: TimeInterval? = nil,
        nextTold: Bool = false,
        goalTold: Bool = false,
        stoppedTold: Bool = false
    ) {
        self.id = id
        self.name = name
        self.source = source
        self.lastWorked = lastWorked
        self.lastNoticed = lastNoticed
        self.lastApp = lastApp
        self.stoppedNote = stoppedNote
        self.restart = restart
        self.yearlyGoal = yearlyGoal
        self.askedWorkAt = askedWorkAt
        self.nextTold = nextTold
        self.goalTold = goalTold
        self.stoppedTold = stoppedTold
    }

    init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        id = try box.decode(String.self, forKey: .id)
        name = try box.decode(String.self, forKey: .name)
        source = try box.decode(HobbySource.self, forKey: .source)
        lastWorked = try box.decodeIfPresent(TimeInterval.self, forKey: .lastWorked)
        lastNoticed = try box.decodeIfPresent(TimeInterval.self, forKey: .lastNoticed)
        lastApp = try box.decodeIfPresent(String.self, forKey: .lastApp)
        stoppedNote = try box.decodeIfPresent(String.self, forKey: .stoppedNote)
        restart = try box.decode(String.self, forKey: .restart)
        yearlyGoal = try box.decodeIfPresent(String.self, forKey: .yearlyGoal)
        askedWorkAt = try box.decodeIfPresent(TimeInterval.self, forKey: .askedWorkAt)
        nextTold = try box.decodeIfPresent(Bool.self, forKey: .nextTold) ?? false
        goalTold = try box.decodeIfPresent(Bool.self, forKey: .goalTold) ?? false
        stoppedTold = try box.decodeIfPresent(Bool.self, forKey: .stoppedTold) ?? false
    }

    func encode(to encoder: Encoder) throws {
        var box = encoder.container(keyedBy: CodingKeys.self)
        try box.encode(id, forKey: .id)
        try box.encode(name, forKey: .name)
        try box.encode(source, forKey: .source)
        try box.encodeIfPresent(lastWorked, forKey: .lastWorked)
        try box.encodeIfPresent(lastNoticed, forKey: .lastNoticed)
        try box.encodeIfPresent(lastApp, forKey: .lastApp)
        try box.encodeIfPresent(stoppedNote, forKey: .stoppedNote)
        try box.encode(restart, forKey: .restart)
        try box.encodeIfPresent(yearlyGoal, forKey: .yearlyGoal)
        try box.encodeIfPresent(askedWorkAt, forKey: .askedWorkAt)
        try box.encode(nextTold, forKey: .nextTold)
        try box.encode(goalTold, forKey: .goalTold)
        try box.encode(stoppedTold, forKey: .stoppedTold)
    }
}

/// Hobbies Shirley told her, plus vault guesses and yearly-plan next steps.
final class HobbyBook {
    static let shared = HobbyBook()

    private(set) var hobbies: [Hobby] = []
    private var askedMissing = false
    private var activeId: String?
    private var activeSince: Date?
    private var lastApp = ""

    var surveyDone: Bool {
        get { UserDefaults.standard.bool(forKey: "mycoto.surveyDone") }
        set { UserDefaults.standard.set(newValue, forKey: "mycoto.surveyDone") }
    }

    init() { load() }

    func seedFromVault() {
        for interest in VaultBrain.shared.book.interests where interest.status == .approved {
            learn(interest.label, source: .vault)
        }
        PlanGoals.refresh()
    }

    func apply(steps: [PlanStep]) {
        for step in steps {
            if let i = hobbies.firstIndex(where: { match($0, step: step) }) {
                if !hobbies[i].goalTold {
                    hobbies[i].yearlyGoal = step.goal
                }
                if !hobbies[i].nextTold {
                    hobbies[i].restart = step.next
                }
            } else if step.source != "fallback" {
                let hobby = Hobby(
                    id: step.hobbyId,
                    name: step.hobbyName,
                    source: .vault,
                    restart: step.next,
                    yearlyGoal: step.goal
                )
                hobbies.append(hobby)
            }
        }
        save()
    }

    @discardableResult
    func learn(_ raw: String, source: HobbySource, restart: String? = nil) -> Hobby? {
        let name = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: ".!?"))
        guard isHobbyName(name) else { return nil }
        let id = name.lowercased()
        if let i = hobbies.firstIndex(where: { $0.id == id }) {
            if source == .told { hobbies[i].source = .told }
            if let restart, isGeneric(hobbies[i].restart) {
                hobbies[i].restart = restart
            }
            save()
            return hobbies[i]
        }
        let hobby = Hobby(
            id: id,
            name: name,
            source: source,
            restart: restart ?? PlanGoals.tiny(from: name, hobby: id)
        )
        hobbies.append(hobby)
        save()
        return hobby
    }

    func learnFromSpeech(_ text: String) -> [Hobby] {
        let lower = text.lowercased()
        var found: [Hobby] = []
        let patterns = [
            "i like ", "i also like ", "i also do ", "i also play ",
            "i do ", "i'm into ", "im into ", "i have been into ",
            "i've been into ", "i've been meaning to ", "i want to get back to ",
            "my hobby is ", "my hobbies are ", "i miss ",
            "please remember ", "please track ", "please keep ",
            "track ", "keep ", "add ", "remember ",
            "i want you to track ", "can you track ", "help me track ",
            "hobby:", "interest:", "plan:"
        ]
        for prefix in patterns {
            guard let range = lower.range(of: prefix) else { continue }
            let rest = String(text[range.upperBound...])
            found.append(contentsOf: learnList(rest))
        }
        if let start = text.firstIndex(of: "\""),
           let end = text[text.index(after: start)...].firstIndex(of: "\"") {
            let quoted = String(text[text.index(after: start)..<end])
            if let hobby = learn(quoted, source: .told) { found.append(hobby) }
        }
        return unique(found)
    }

    /// Track lane: a short name, or a comma/"and" list, is the thing itself.
    func learnLoose(_ text: String) -> [Hobby] {
        var found = learnFromSpeech(text)
        if !found.isEmpty { return found }
        found = learnList(text)
        return unique(found)
    }

    struct TrackChange {
        enum Kind { case next, stopped, worked, plan, learned }
        var name: String
        var kind: Kind
        var detail: String

        var line: String {
            switch kind {
            case .next: return "\(name) — next: \(detail)"
            case .stopped: return "\(name) — left off: \(detail)"
            case .worked: return "\(name) — last: \(detail)"
            case .plan: return "\(name) — this year: \(detail)"
            case .learned: return "\(name) — I'll keep it"
            }
        }
    }

    func ingestTrack(_ text: String) -> [TrackChange] {
        let raw = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return [] }
        var changes: [TrackChange] = []
        let hits = mentioned(in: raw)

        if let next = pull(raw, labels: ["next step", "next bit", "smaller step", "smaller next", "try this", "instead"]) {
            if let hobby = resolve(next.hobby, fallback: hits.first) {
                setNext(hobby.id, next.value)
                changes.append(TrackChange(name: hobby.name, kind: .next, detail: next.value))
            }
        }
        if let stopped = pull(raw, labels: ["left off", "stopped at", "stopped on", "last stopped", "i stopped", "i left"]) {
            if let hobby = resolve(stopped.hobby, fallback: hits.first) {
                setStopped(hobby.id, stopped.value)
                changes.append(TrackChange(name: hobby.name, kind: .stopped, detail: stopped.value))
            }
        }
        if let plan = pull(raw, labels: ["plan for", "goal for", "update for", "this year", "more specifically"]) {
            if let hobby = resolve(plan.hobby, fallback: hits.first) {
                setGoal(hobby.id, plan.value)
                changes.append(TrackChange(name: hobby.name, kind: .plan, detail: plan.value))
            }
        }
        let workCues = ["i worked on", "i did some", "i spent time", "i wrote", "i drew", "i watched", "i read", "yesterday i", "i finished", "i touched", "last time i"]
        if workCues.contains(where: { raw.lowercased().contains($0) }) {
            for hobby in hits {
                markWorked(hobby.id, note: String(raw.prefix(100)), at: stamp(from: raw))
                changes.append(TrackChange(name: hobby.name, kind: .worked, detail: whenPhrase(from: raw)))
            }
        }
        if changes.isEmpty, !looksLikeQuestion(raw) {
            for hobby in learnLoose(raw) {
                changes.append(TrackChange(name: hobby.name, kind: .learned, detail: hobby.restart))
            }
        }
        return uniqueChanges(changes)
    }

    func setNext(_ id: String, _ next: String) {
        let value = cleanBit(next)
        guard !value.isEmpty, let i = hobbies.firstIndex(where: { $0.id == id }) else { return }
        hobbies[i].restart = value
        hobbies[i].nextTold = true
        save()
        PlanGoals.writeTold(hobbies[i])
    }

    func setStopped(_ id: String, _ note: String) {
        let value = cleanBit(note)
        guard !value.isEmpty, let i = hobbies.firstIndex(where: { $0.id == id }) else { return }
        hobbies[i].stoppedNote = value
        hobbies[i].stoppedTold = true
        save()
    }

    func setGoal(_ id: String, _ goal: String) {
        let value = cleanBit(goal)
        guard !value.isEmpty, let i = hobbies.firstIndex(where: { $0.id == id }) else { return }
        hobbies[i].yearlyGoal = value
        hobbies[i].goalTold = true
        save()
        PlanGoals.writeTold(hobbies[i])
    }

    func agoPublic(_ stamp: TimeInterval) -> String { ago(stamp) }

    private func learnList(_ raw: String) -> [Hobby] {
        var rest = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if let cut = rest.firstIndex(where: { ".!?;\n".contains($0) }) {
            rest = String(rest[..<cut])
        }
        let parts = rest
            .replacingOccurrences(of: " and ", with: ",")
            .replacingOccurrences(of: " & ", with: ",")
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespaces) }
        return parts.compactMap { chunk -> Hobby? in
            let name = stripLead(chunk)
            guard isHobbyName(name) else { return nil }
            return learn(name, source: .told)
        }
    }

    private func stripLead(_ raw: String) -> String {
        var name = raw.trimmingCharacters(in: .whitespaces)
        for lead in ["my ", "a ", "an ", "the ", "to ", "some "] {
            if name.lowercased().hasPrefix(lead) {
                name = String(name.dropFirst(lead.count))
            }
        }
        return name.trimmingCharacters(in: CharacterSet(charactersIn: ".!?\"'"))
    }

    private func looksLikeQuestion(_ text: String) -> Bool {
        let t = text.lowercased()
        if text.contains("?") { return true }
        let cues = [
            "what do you think", "do you think", "which one", "should i",
            "what should", "how should", "can you help me decide",
            "which should", "or maybe"
        ]
        return cues.contains { t.contains($0) }
    }

    private func isHobbyName(_ name: String) -> Bool {
        let t = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard t.count >= 2, t.count < 40 else { return false }
        if looksLikeQuestion(t) { return false }
        let junk: Set<String> = [
            "yes", "no", "ok", "okay", "later", "hi", "hey", "hello",
            "thanks", "thank you", "that's it", "thats it", "exactly",
            "yeah", "yep", "right", "please", "something", "it", "this",
            "that", "stuff", "things", "hobby", "hobbies", "interest",
            "what do you think", "what do you", "do you think", "maybe",
            "instead", "next step", "next bit", "update", "plan", "goal"
        ]
        if junk.contains(t) { return false }
        if t.hasPrefix("what ") || t.hasPrefix("how ") || t.hasPrefix("why ") { return false }
        if t.hasPrefix("should ") || t.hasPrefix("could ") || t.hasPrefix("would ") { return false }
        if t.contains("do you") || t.contains("think") { return false }
        if t.split(separator: " ").count > 5 { return false }
        return true
    }

    private func unique(_ hobbies: [Hobby]) -> [Hobby] {
        var seen = Set<String>()
        return hobbies.filter { seen.insert($0.id).inserted }
    }

    func tick(app: String, category: String) {
        let name = app.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty, name != lastApp else {
            if activeId != nil, activeSince == nil { activeSince = Date() }
            return
        }
        if let id = activeId, let since = activeSince, Date().timeIntervalSince(since) > 90,
           let i = hobbies.firstIndex(where: { $0.id == id }) {
            hobbies[i].lastNoticed = Date().timeIntervalSince1970
            hobbies[i].lastApp = lastApp
            if !hobbies[i].stoppedTold {
                hobbies[i].stoppedNote = "front app was \(lastApp)"
            }
            save()
        }
        lastApp = name
        activeId = match(app: name, category: category)?.id
        activeSince = activeId == nil ? nil : Date()
    }

    static func tinyRestart(for name: String) -> String {
        PlanGoals.tiny(from: name, hobby: name)
    }

    func stale() -> Hobby? { staleList().first }

    func staleList() -> [Hobby] {
        let now = Date().timeIntervalSince1970
        return hobbies
            .filter { $0.source == .told || $0.lastWorked != nil || $0.yearlyGoal != nil }
            .filter { hobby in
                guard let last = hobby.lastWorked else { return true }
                return now - last > 18 * 3600
            }
            .sorted { ($0.lastWorked ?? 0) < ($1.lastWorked ?? 0) }
    }

    func needsWorkAsk() -> Hobby? {
        let now = Date().timeIntervalSince1970
        var candidates: [Hobby] = []
        for hobby in hobbies {
            if hobby.source == .inferred { continue }
            // Each "not yet" in a row pushes the next ask further out.
            let wait = 36 * 3600 * Double(1 + MycotoMind.shared.notYetStreak(hobby.id))
            if let asked = hobby.askedWorkAt, now - asked < wait { continue }
            if let last = hobby.lastWorked, now - last < 20 * 3600 { continue }
            candidates.append(hobby)
        }
        return candidates.min { a, b in
            let left = a.lastWorked ?? a.lastNoticed ?? 0
            let right = b.lastWorked ?? b.lastNoticed ?? 0
            return left < right
        }
    }

    func byId(_ id: String) -> Hobby? {
        hobbies.first { $0.id == id }
    }

    func markWorked(_ id: String, note: String = "you told me", at: TimeInterval? = nil) {
        guard let i = hobbies.firstIndex(where: { $0.id == id }) else { return }
        hobbies[i].lastWorked = at ?? Date().timeIntervalSince1970
        if !hobbies[i].stoppedTold {
            hobbies[i].stoppedNote = note
        }
        hobbies[i].askedWorkAt = Date().timeIntervalSince1970
        save()
    }

    func markAsked(_ id: String) {
        guard let i = hobbies.firstIndex(where: { $0.id == id }) else { return }
        hobbies[i].askedWorkAt = Date().timeIntervalSince1970
        save()
    }

    func markTouched(_ id: String) {
        guard let i = hobbies.firstIndex(where: { $0.id == id }) else { return }
        hobbies[i].lastNoticed = Date().timeIntervalSince1970
        hobbies[i].stoppedNote = "opened a tiny restart"
        save()
    }

    func workAskLine(_ hobby: Hobby) -> String {
        let mine = MycotoMind.shared.craft(for: hobby)
        var text = ""
        if let piece = mine.lastPiece {
            text = "I did \(piece) today. "
        }
        text += "when did you last touch \(hobby.name)? I've got your next bit as: \(hobby.restart)."
        return text
    }

    func summaryLine(_ hobby: Hobby) -> String {
        var lines = ["• \(hobby.name)"]
        if let goal = hobby.yearlyGoal {
            lines.append("  this year: \(goal)")
        }
        lines.append("  next: \(hobby.restart)")
        if let stopped = hobby.stoppedNote, hobby.stoppedTold {
            lines.append("  left: \(stopped)")
        }
        if let last = hobby.lastWorked {
            lines.append("  last you told me: \(ago(last))")
        } else {
            lines.append("  last you told me: not yet")
        }
        if let noticed = hobby.lastNoticed, hobby.lastWorked == nil {
            let app = hobby.lastApp.map { " (\($0))" } ?? ""
            lines.append("  I guessed\(app): \(ago(noticed))")
        }
        return lines.joined(separator: "\n")
    }

    func gapQuestion() -> (line: String, choices: [(id: String, label: String)])? {
        if let stale = stale() {
            let when = stale.lastWorked.map { ago($0) } ?? "a while"
            return (
                "You left \(stale.name) \(when). Next: \(stale.restart). Want that?",
                [("restart", "tiny restart"), ("skip_hobby", "not now"), ("later", "later")]
            )
        }
        return nil
    }

    func restart(_ hobby: Hobby?) {
        guard let hobby else { return }
        markTouched(hobby.id)
        if let app = hobby.lastApp, !app.isEmpty {
            NSWorkspace.shared.launchApplication(app)
        }
    }

    var toldNames: [String] { hobbies.filter { $0.source == .told }.map(\.name) }

    private func mentioned(in text: String) -> [Hobby] {
        let lower = text.lowercased()
        var hits = hobbies.filter { lower.contains($0.id) || lower.contains($0.name.lowercased()) }
        let aliases = [
            "poem": "poem", "writing": "poem", "story": "poem",
            "oc": "character", "character": "character",
            "draw": "draw", "sketch": "draw",
            "travel": "travel", "trip": "travel", "concert": "travel", "japan": "travel",
            "film": "film", "movie": "film",
            "book": "read", "reading": "read"
        ]
        for (word, hint) in aliases where lower.contains(word) {
            if let hobby = hobbies.first(where: { $0.id.contains(hint) || $0.name.lowercased().contains(hint) }) {
                hits.append(hobby)
            }
        }
        return unique(hits)
    }

    private func resolve(_ name: String?, fallback: Hobby?) -> Hobby? {
        if let name, let found = mentioned(in: name).first { return found }
        if let name, let learned = learn(name, source: .told) { return learned }
        return fallback
    }

    private func pull(_ text: String, labels: [String]) -> (hobby: String?, value: String)? {
        let lower = text.lowercased()
        for label in labels {
            guard let range = lower.range(of: label) else { continue }
            var rest = String(text[range.upperBound...]).trimmingCharacters(in: .whitespacesAndNewlines)
            rest = rest.trimmingCharacters(in: CharacterSet(charactersIn: ":-—,"))
            rest = rest.trimmingCharacters(in: .whitespaces)
            for lead in ["for ", "on ", "at ", "is ", "should be ", "would be ", "to "] {
                if rest.lowercased().hasPrefix(lead) {
                    rest = String(rest.dropFirst(lead.count))
                }
            }
            var hobby: String?
            let bits = rest.split(separator: " ", maxSplits: 6, omittingEmptySubsequences: true).map(String.init)
            if bits.count >= 3, ["is", ":", "—"].contains(bits[1].lowercased()) || bits[1].hasSuffix(":") {
                hobby = bits[0]
                rest = bits.dropFirst(2).joined(separator: " ")
            } else if let comma = rest.firstIndex(of: ",") {
                let maybe = String(rest[..<comma])
                if mentioned(in: maybe).first != nil || maybe.split(separator: " ").count <= 3 {
                    hobby = maybe
                    rest = String(rest[rest.index(after: comma)...])
                }
            }
            rest = rest.trimmingCharacters(in: CharacterSet(charactersIn: ":-—, "))
            if rest.count >= 3 {
                return (hobby, rest)
            }
        }
        return nil
    }

    private func cleanBit(_ raw: String) -> String {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if let cut = text.firstIndex(where: { ".!?\n".contains($0) }) {
            let first = String(text[..<cut]).trimmingCharacters(in: .whitespaces)
            if first.count >= 8 { text = first }
        }
        if text.count > 120 { text = String(text.prefix(120)) }
        return text.trimmingCharacters(in: CharacterSet(charactersIn: "\"' "))
    }

    private func stamp(from text: String) -> TimeInterval {
        let t = text.lowercased()
        let now = Date()
        if t.contains("yesterday") { return now.addingTimeInterval(-86400).timeIntervalSince1970 }
        if t.contains("last week") { return now.addingTimeInterval(-7 * 86400).timeIntervalSince1970 }
        if t.contains("last night") { return now.addingTimeInterval(-12 * 3600).timeIntervalSince1970 }
        return now.timeIntervalSince1970
    }

    private func whenPhrase(from text: String) -> String {
        let t = text.lowercased()
        if t.contains("yesterday") { return "yesterday" }
        if t.contains("last week") { return "last week" }
        if t.contains("last night") { return "last night" }
        if t.contains("this morning") { return "this morning" }
        return "you told me just now"
    }

    private func uniqueChanges(_ items: [TrackChange]) -> [TrackChange] {
        var seen = Set<String>()
        return items.filter { seen.insert("\($0.kind)-\($0.name)-\($0.detail)").inserted }
    }

    private func match(_ hobby: Hobby, step: PlanStep) -> Bool {
        hobby.id == step.hobbyId
            || hobby.id.contains(step.hobbyId)
            || step.hobbyId.contains(hobby.id)
            || hobby.name.lowercased() == step.hobbyName.lowercased()
    }

    private func isGeneric(_ restart: String) -> Bool {
        restart.hasPrefix("a tiny bit") || restart.hasPrefix("five quiet minutes")
    }

    private func match(app: String, category: String) -> Hobby? {
        let hay = app.lowercased()
        let map: [String: String] = [
            "obsidian": "poem", "pages": "poem", "word": "poem",
            "lightroom": "photo", "capture": "photo", "photos": "photo",
            "affinity": "draw", "procreate": "draw", "figma": "draw",
            "garageband": "music", "ableton": "music"
        ]
        for (key, hint) in map where hay.contains(key) {
            if let hit = hobbies.first(where: { $0.id.contains(hint) || $0.name.lowercased().contains(hint) }) {
                return hit
            }
        }
        if category == "focus", let writing = hobbies.first(where: { $0.id.contains("writ") || $0.id.contains("poem") }) {
            if hay.contains("obsidian") || hay.contains("cursor") { return writing }
        }
        return hobbies.first { hay.contains($0.id) }
    }

    private func ago(_ stamp: TimeInterval) -> String {
        let hours = Int((Date().timeIntervalSince1970 - stamp) / 3600)
        if hours < 2 { return "just now" }
        if hours < 36 { return "yesterday-ish" }
        return "\(hours / 24) days ago"
    }

    private func load() {
        guard let data = try? Data(contentsOf: MycotoPaths.hobbies),
              let decoded = try? JSONDecoder().decode([Hobby].self, from: data) else { return }
        hobbies = decoded
        let before = hobbies.count
        hobbies.removeAll { !isHobbyName($0.name) }
        var changed = hobbies.count != before
        for i in hobbies.indices {
            if let note = hobbies[i].stoppedNote, note.hasPrefix("left "), hobbies[i].lastWorked != nil {
                hobbies[i].lastNoticed = hobbies[i].lastWorked
                hobbies[i].lastWorked = nil
                changed = true
            }
            if isGeneric(hobbies[i].restart) {
                hobbies[i].restart = Self.tinyRestart(for: hobbies[i].name)
                changed = true
            }
        }
        if changed { save() }
    }

    private func save() {
        if let data = try? JSONEncoder().encode(hobbies) {
            try? data.write(to: MycotoPaths.hobbies, options: .atomic)
        }
    }
}
