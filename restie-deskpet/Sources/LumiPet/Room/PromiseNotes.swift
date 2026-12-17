import Foundation

/// Keeps Tasks/Promises.md in the Obsidian vault in step with this week's promises, so the
/// Obsidian Mycoto can show them under Tasks → Promises. Lines use Tasks-plugin syntax:
///   - [ ] find the chords (guitar, 7pm) ⏳ 2026-10-19 #promise 🆔 a1b2c3d4
/// Checking a line off in Obsidian counts as "did it". Everything else is written from here.
enum PromiseNotes {
    static let relativePath = "Tasks/Promises.md"
    private static var syncing = false

    private static var url: URL? {
        VaultLocator.openVault()?.appendingPathComponent(relativePath)
    }

    static func shortId(_ id: String) -> String {
        String(id.replacingOccurrences(of: "-", with: "").lowercased().prefix(8))
    }

    /// What we last wrote, so only edits made in Obsidian count. Without it, a stale line
    /// (written before a "did it" here) would look like an untick and reopen the promise.
    private static var lastWrittenURL: URL { MycotoPaths.support.appendingPathComponent("promises-note-last.md") }

    private static func checkboxes(_ text: String) -> [String: Bool] {
        var out: [String: Bool] = [:]
        for line in text.components(separatedBy: "\n") {
            let t = line.trimmingCharacters(in: .whitespaces)
            guard let range = t.range(of: #"🆔\s*([a-z0-9]{8})"#, options: .regularExpression) else { continue }
            let sid = String(t[range].suffix(8))
            if t.hasPrefix("- [x]") || t.hasPrefix("- [X]") { out[sid] = true }
            else if t.hasPrefix("- [ ]") { out[sid] = false }
        }
        return out
    }

    /// Checkbox changes made in Obsidian since our last write → did it / reopen. Returns steps marked done.
    @discardableResult
    static func pull() -> [String] {
        guard let url, let text = try? String(contentsOf: url, encoding: .utf8) else { return [] }
        let written = try? String(contentsOf: lastWrittenURL, encoding: .utf8)
        if text == written { return [] }
        let before = written.map(checkboxes) ?? [:]
        var done: [String] = []
        let open = HobbyLoop.shared.thisWeek
        let finished = HobbyLoop.shared.recentlyDone(limit: 12)
        for (sid, checked) in checkboxes(text) {
            guard let was = before[sid] ?? (written == nil ? false : nil), was != checked else { continue }
            if checked, let promise = open.first(where: { shortId($0.id) == sid }) {
                HobbyLoop.shared.didIt(promise.id)
                done.append(promise.step)
            } else if !checked, written != nil, let promise = finished.first(where: { shortId($0.id) == sid }),
                      HobbyLoop.shared.canPromise {
                HobbyLoop.shared.reopen(promise.id)
            }
        }
        return done
    }

    /// Rewrite the note from the loop. Pulls first so a fresh tick in Obsidian is never lost.
    static func sync() {
        guard !syncing, let url else { return }
        syncing = true
        defer { syncing = false }
        for step in pull() {
            Mailbox.shared.system("you checked off \"\(step)\" in Obsidian. nice.")
        }
        let current = try? String(contentsOf: url, encoding: .utf8)
        // Don't add a note to the vault until there is something to show.
        if current == nil, HobbyLoop.shared.thisWeek.isEmpty, HobbyLoop.shared.recentlyDone(limit: 1).isEmpty { return }
        let next = render()
        guard current != next else {
            try? next.write(to: lastWrittenURL, atomically: true, encoding: .utf8)
            return
        }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? next.write(to: url, atomically: true, encoding: .utf8)
        try? next.write(to: lastWrittenURL, atomically: true, encoding: .utf8)
    }

    private static func render() -> String {
        let loop = HobbyLoop.shared
        let day = DateFormatter()
        day.dateFormat = "yyyy-MM-dd"
        day.locale = Locale(identifier: "en_US_POSIX")
        func line(_ p: LoopPromise, done: Bool) -> String {
            let hobby = loop.hobby(p.hobbyId)?.name ?? "hobby"
            let clean = p.step.replacingOccurrences(of: "\n", with: " ").replacingOccurrences(of: "#", with: "")
            var s = "- [\(done ? "x" : " ")] \(clean) (\(hobby), \(time(p.date))) ⏳ \(day.string(from: p.date)) #promise 🆔 \(shortId(p.id))"
            if done, let at = p.doneAt { s += " ✅ \(day.string(from: Date(timeIntervalSince1970: at)))" }
            return s
        }
        let open = loop.thisWeek.map { line($0, done: false) }
        let done = loop.recentlyDone(limit: 12).map { line($0, done: true) }
        return """
        ---
        type: task-list
        ---
        # Promises

        Tiny steps you promised Mycoto. She keeps this note in sync: new promises show up here, and checking one off here counts as "did it". Change steps or times from her corkboard; other edits here may be overwritten.

        ## This week

        \(open.isEmpty ? "_No promises right now._" : open.joined(separator: "\n"))

        ## Done

        \(done.isEmpty ? "_Nothing yet._" : done.joined(separator: "\n"))

        """
    }

    private static func time(_ date: Date) -> String {
        let cal = Calendar.current
        let h = cal.component(.hour, from: date)
        let m = cal.component(.minute, from: date)
        let hour = h % 12 == 0 ? 12 : h % 12
        return m == 0 ? "\(hour)\(h < 12 ? "am" : "pm")" : "\(hour):\(String(format: "%02d", m))\(h < 12 ? "am" : "pm")"
    }
}
