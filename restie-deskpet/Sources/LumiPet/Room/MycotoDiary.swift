import Foundation

struct DiaryEntry: Codable {
    var at: Date
    var kind: String
    var text: String
}

final class MycotoDiary {
    static let shared = MycotoDiary()

    private(set) var entries: [DiaryEntry] = []
    var latest: String? { entries.last?.text }

    private init() { load() }

    func shouldWrite(kind: String, chatty: Double, now: Date = Date()) -> Bool {
        let minGap: TimeInterval
        switch kind {
        case "journal": minGap = 90 * 60
        case "sketch": minGap = 3 * 3600
        default: minGap = 4 * 3600
        }
        if let last = entries.last, now.timeIntervalSince(last.at) < minGap { return false }
        if kind == "journal" { return true }
        if kind == "sketch" { return chatty > 0.45 && Double.random(in: 0...1) < 0.55 }
        return chatty > 0.35 && Double.random(in: 0...1) < 0.4
    }

    func prompt(kind: String, world: LifeWorld, memory: LifeMemory) -> String {
        let hour = Int(world.hour)
        let minute = Int((world.hour - Double(hour)) * 60)
        let clock = String(format: "%02d:%02d", hour, minute)
        let weather = world.raining ? "raining" : "not raining"
        let recent = memory.recent.suffix(5).joined(separator: ", ")
        let mood: String
        if (memory.needs["energy"] ?? 50) < 30 { mood = "tired" }
        else if (memory.needs["calm"] ?? 50) < 30 { mood = "a little frazzled" }
        else if world.hour >= 21 { mood = "winding down" }
        else { mood = "ordinary" }
        let whereSheIs: String
        switch kind {
        case "journal": whereSheIs = "writing in her journal at the desk"
        case "sketch": whereSheIs = "sketching at the desk"
        case "think": whereSheIs = "sitting on the rug thinking"
        default: whereSheIs = "at her laptop working on one of her projects"
        }
        let recentPages = entries.suffix(3).map(\.text).joined(separator: " / ")
        return """
        Write one private diary entry as Mycoto. She is \(whereSheIs).
        Time \(clock). \(weather). Mood: \(mood). Recent doings: \(recent.isEmpty ? "a quiet stretch" : recent). Music \(world.musicPlaying ? "on" : "off").
        \(ShirleyDay.diaryContext())
        Recent pages (do NOT repeat their ideas or phrasing): \(String(recentPages.prefix(300)))
        Write about something specific from her own day: progress or a fumble on one of her projects, a souvenir, the plant, the weather, or one small thing she noticed about Shirley. Have an opinion. Funny or tender, not mopey.
        Rules: 1-2 short sentences, first person, lowercase is fine. Never "pretending to work", never "supposed to be working". No greeting, no hashtags, no pep talk.
        """
    }

    func ingest(_ raw: String, kind: String) -> DiaryEntry? {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.hasPrefix("\"") && text.hasSuffix("\"") && text.count > 2 {
            text = String(text.dropFirst().dropLast())
        }
        for prefix in ["Mycoto:", "mycoto:", "Diary:", "Entry:"] {
            if text.lowercased().hasPrefix(prefix.lowercased()) {
                text = String(text.dropFirst(prefix.count)).trimmingCharacters(in: .whitespacesAndNewlines)
            }
        }
        text = String(text.prefix(280)).trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count >= 8 else { return nil }
        let entry = DiaryEntry(at: Date(), kind: kind, text: text)
        entries.append(entry)
        if entries.count > 40 { entries.removeFirst(entries.count - 40) }
        save()
        exportText()
        // Her pages are her keepsakes (shelf → Mycoto), not mail.
        return entry
    }

    func exportText() {
        MycotoPaths.seedShelf()
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd HH:mm"
        let body: String
        if entries.isEmpty {
            body = "Mycoto has not written yet.\n"
        } else {
            body = entries.map { "\(formatter.string(from: $0.at))\n\($0.text)\n" }.joined(separator: "\n")
        }
        try? body.write(to: MycotoPaths.diaryText, atomically: true, encoding: .utf8)
    }

    private func load() {
        guard let data = try? Data(contentsOf: MycotoPaths.diary),
              let decoded = try? JSONDecoder().decode([DiaryEntry].self, from: data) else { return }
        entries = decoded
    }

    private func save() {
        guard let data = try? JSONEncoder().encode(entries) else { return }
        try? data.write(to: MycotoPaths.diary, options: .atomic)
        exportText()
    }
}
