import Foundation

struct KeptThing: Codable {
    var id: String
    var phrase: String
    var claim: String
    var source: String
    var agreedAt: TimeInterval
    var lastTouched: TimeInterval?
    var workedNote: String?
}

/// Obstacles and goals Shirley agreed with. Lives next to hobbies.
/// Morning skip talk and later "what did you work on" read from here.
final class KeepBook {
    static let shared = KeepBook()

    private(set) var items: [KeptThing] = []

    init() { load() }

    var latest: KeptThing? { items.last }

    var phrases: [String] { items.map(\.phrase) }

    func seedFromVault() {
        for memory in VaultBrain.shared.book.assumptions where memory.status == .approved {
            keep(phrase: memory.phrase, claim: memory.claim, source: "vault", at: memory.askedAt)
        }
    }

    @discardableResult
    func keep(phrase: String, claim: String, source: String, at: TimeInterval? = nil) -> KeptThing? {
        let bit = phrase.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = claim.trimmingCharacters(in: .whitespacesAndNewlines)
        guard bit.count >= 2 || body.count >= 12 else { return nil }
        let id = (bit.isEmpty ? body : bit).lowercased()
        if let i = items.firstIndex(where: { $0.id == id }) {
            items[i].claim = body.isEmpty ? items[i].claim : body
            items[i].agreedAt = at ?? Date().timeIntervalSince1970
            save()
            return items[i]
        }
        let item = KeptThing(
            id: id,
            phrase: bit.isEmpty ? String(body.prefix(40)) : bit,
            claim: body.isEmpty ? bit : body,
            source: source,
            agreedAt: at ?? Date().timeIntervalSince1970,
            lastTouched: nil,
            workedNote: nil
        )
        items.append(item)
        if items.count > 20 { items.removeFirst(items.count - 20) }
        save()
        return item
    }

    func rememberWork(_ note: String) {
        guard let i = items.indices.last else { return }
        items[i].lastTouched = Date().timeIntervalSince1970
        items[i].workedNote = note
        save()
    }

    func contextLine() -> String {
        guard !items.isEmpty else { return "none yet" }
        return items.suffix(4).map(\.phrase).joined(separator: "; ")
    }

    func closeLine(phrase: String) -> String {
        let bit = phrase.isEmpty ? "that" : phrase
        return "I'll keep that in mind. thanks for telling me. we'll work toward \"\(bit)\". I'll use it when I look at the day — including what to skip. a tiny next step, only because you said that's it: the smallest piece that does not ask you to finish the whole thing."
    }

    static func isAgreement(_ text: String) -> Bool {
        let t = text.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
        let phrases = [
            "that's it", "thats it", "that is it",
            "that's right", "thats right", "that's the one",
            "that's me", "thats me",
            "i agree", "i think that's it", "i think thats it",
            "exactly", "you got it", "yes exactly", "yeah exactly"
        ]
        if phrases.contains(where: { t.contains($0) }) { return true }
        return t == "yes" || t == "yeah" || t == "yep" || t == "right"
    }

    static func quotedPhrase(in text: String) -> String? {
        guard let start = text.firstIndex(of: "\""),
              let end = text[text.index(after: start)...].firstIndex(of: "\"") else { return nil }
        let value = String(text[text.index(after: start)..<end]).trimmingCharacters(in: .whitespaces)
        return value.count >= 2 && value.count < 50 ? value : nil
    }

    private func load() {
        guard let data = try? Data(contentsOf: MycotoPaths.keeps),
              let decoded = try? JSONDecoder().decode([KeptThing].self, from: data) else { return }
        items = decoded
    }

    private func save() {
        if let data = try? JSONEncoder().encode(items) {
            try? data.write(to: MycotoPaths.keeps, options: .atomic)
        }
    }
}
