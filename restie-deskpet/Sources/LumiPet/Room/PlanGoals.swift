import Foundation

struct PlanStep {
    var hobbyId: String
    var hobbyName: String
    var goal: String
    var next: String
    var source: String
}

/// Local yearly-plan reader. Note bodies stay on this Mac.
enum PlanGoals {
    static func refresh() {
        HobbyBook.shared.apply(steps: load())
        ensureInterestsFormat()
    }

    static func step(for hobby: Hobby) -> PlanStep? {
        load().first { $0.hobbyId == hobby.id || hobby.id.contains($0.hobbyId) || $0.hobbyId.contains(hobby.id) }
    }

    static func load() -> [PlanStep] {
        let notes = planNotes()
        var written = parseWrittenSteps(in: notes)
        let fromPlans = parsePlanCheckboxes(in: notes)
        for step in fromPlans where !written.contains(where: { $0.hobbyId == step.hobbyId }) {
            written.append(step)
        }
        if !written.contains(where: { $0.hobbyId == "travel" }) {
            written.append(PlanStep(
                hobbyId: "travel",
                hobbyName: "travel",
                goal: "get out for something live",
                next: "look up three concerts or shows in the next 3 months",
                source: "fallback"
            ))
        }
        return written
    }

    private static func planNotes() -> [(title: String, folder: String, text: String)] {
        guard let vault = VaultLocator.openVault() else { return [] }
        let year = Calendar.current.component(.year, from: Date())
        let roots = [
            vault.appendingPathComponent("Plans/Annual Plans/\(year)", isDirectory: true),
            vault.appendingPathComponent("Plans/Media Plans", isDirectory: true),
            vault.appendingPathComponent("Home", isDirectory: true)
        ]
        var notes: [(String, String, String)] = []
        let fm = FileManager.default
        for root in roots {
            guard let items = try? fm.contentsOfDirectory(at: root, includingPropertiesForKeys: nil) else { continue }
            for url in items where url.pathExtension.lowercased() == "md" {
                guard let text = try? String(contentsOf: url, encoding: .utf8) else { continue }
                notes.append((url.deletingPathExtension().lastPathComponent, root.lastPathComponent, text))
            }
        }
        return notes
    }

    private static func parseWrittenSteps(in notes: [(title: String, folder: String, text: String)]) -> [PlanStep] {
        guard let interests = notes.first(where: { $0.title.lowercased() == "interests" }) else { return [] }
        guard let block = slice(interests.text, start: "<!-- mycoto:steps -->", end: "<!-- /mycoto:steps -->") else { return [] }
        return block.split(separator: "\n").compactMap { line -> PlanStep? in
            var raw = String(line).trimmingCharacters(in: .whitespaces)
            guard raw.hasPrefix("-") else { return nil }
            raw.removeFirst()
            let parts = raw.components(separatedBy: "—").map { $0.trimmingCharacters(in: .whitespaces) }
            guard parts.count >= 2, let name = parts.first, !name.isEmpty else { return nil }
            let goal = parts.count >= 2 ? parts[1] : ""
            let next = parts.count >= 3 ? parts[2] : tiny(from: goal, hobby: name)
            return PlanStep(
                hobbyId: name.lowercased(),
                hobbyName: name,
                goal: goal,
                next: next,
                source: "Interests.md"
            )
        }
    }

    private static func parsePlanCheckboxes(in notes: [(title: String, folder: String, text: String)]) -> [PlanStep] {
        var found: [PlanStep] = []
        var seen = Set<String>()
        for note in notes {
            var section = note.title
            for raw in note.text.split(separator: "\n", omittingEmptySubsequences: false) {
                let line = String(raw).trimmingCharacters(in: .whitespaces)
                if line.hasPrefix("#") {
                    section = line.trimmingCharacters(in: CharacterSet(charactersIn: "# ")).lowercased()
                    continue
                }
                if !line.hasPrefix("-"), line.count < 40, !line.contains("[["), !line.contains(":"), !line.isEmpty {
                    section = line.lowercased()
                }
                let unchecked = line.hasPrefix("- [ ]") || line.hasPrefix("* [ ]")
                if line.hasPrefix("- [x]") || line.hasPrefix("- [X]") || line.hasPrefix("* [x]") { continue }
                guard unchecked else { continue }
                let goal = String(line.dropFirst(5)).trimmingCharacters(in: .whitespaces)
                guard goal.count >= 2, goal.count < 80 else { continue }
                guard let mapped = map(goal: goal, section: section) else { continue }
                if seen.contains(mapped.id) { continue }
                seen.insert(mapped.id)
                found.append(PlanStep(
                    hobbyId: mapped.id,
                    hobbyName: mapped.name,
                    goal: goal,
                    next: tiny(from: goal, hobby: mapped.id),
                    source: note.title
                ))
            }
        }
        return found
    }

    private static func map(goal: String, section: String) -> (id: String, name: String)? {
        let t = goal.lowercased()
        let s = section.lowercased()
        if t.contains("concert") || t.contains("演出") || t.contains("japan") || t.contains("itinerary") || t.contains("travel") {
            return ("travel", "travel")
        }
        if t.contains("短故事") || t.contains("段故事") || t.contains("poem") || t.contains("poetry") || t.contains("诗") || t.contains("故事") {
            return ("the poems", "the poems")
        }
        if t.contains("oc") || t.contains("设定") || t.contains("约稿") || t.contains("character") {
            if t.contains("画") || t.contains("draw") { return ("drawing", "drawing") }
            return ("the characters", "the characters")
        }
        if t.contains("draw") || t.contains("art class") || t.contains("sketch") || t.contains("portrait") || t.contains("画") {
            return ("drawing", "drawing")
        }
        if t.contains("photo") || t.contains("camera") { return ("photography", "photography") }
        if s.contains("to read") || t.contains("frankenstein") || t.contains("book") || t.contains("五本") || t.contains("read ") {
            return ("reading", "reading")
        }
        if s.contains("to watch") || t.contains("电影") || t.contains("movie") || t.contains("film") || t.contains("剧") {
            return ("films", "films and stories")
        }
        if s.contains("interest"), t.contains("故事") { return ("the poems", "the poems") }
        return nil
    }

    static func tiny(from goal: String, hobby: String) -> String {
        let t = goal.lowercased()
        if t.contains("短故事") || t.contains("段故事") || t.contains("故事") || t.contains("story") {
            return "one sentence of that short story"
        }
        if t.contains("设定") { return "add one detail to one OC" }
        if t.contains("约稿") || t.contains("网站") { return "look at one artist, or one page for the OC site" }
        if t.contains("art class") { return "look up one art class near you" }
        if t.contains("poetry class") { return "one leftover exercise from the poetry class" }
        if t.contains("电影") || t.contains("movie") || t.contains("watch") { return "ten minutes of one film, then one line in the review note" }
        if t.contains("书") || t.contains("book") || t.contains("read") { return "two pages of the next unread book" }
        if t.contains("concert") || t.contains("演出") { return goal }
        if t.contains("draw") || t.contains("画") { return "one small drawing, not a finished piece" }
        if hobby.contains("travel") { return "look up three concerts or shows in the next 3 months" }
        if goal.count <= 52 { return "the smallest piece: \(goal)" }
        return "five quiet minutes of \(hobby), anywhere"
    }

    /// A next bit small enough that "not yet" stops being the answer.
    static func smaller(for hobby: Hobby) -> String {
        let id = hobby.id.lowercased() + " " + hobby.name.lowercased()
        let ladder: [String]
        if id.contains("poem") || id.contains("writ") || id.contains("story") {
            ladder = ["write one bad line for it, then stop", "open the file and read the last line you wrote"]
        } else if id.contains("character") || id.contains("oc") {
            ladder = ["give one OC a single new detail, even a dumb one", "reread one OC's page"]
        } else if id.contains("draw") || id.contains("sketch") || id.contains("art") {
            ladder = ["draw one circle on whatever paper is closest", "look at one drawing you like for a minute"]
        } else if id.contains("travel") {
            ladder = ["look up one show, just one", "save one place you'd like to go"]
        } else if id.contains("film") || id.contains("movie") {
            ladder = ["watch the first five minutes of anything on the list", "write one line about the last thing you watched"]
        } else if id.contains("read") || id.contains("book") {
            ladder = ["read one page, standing up", "put the book somewhere you'll see it"]
        } else {
            ladder = ["open it and look at it for two minutes. that counts"]
        }
        if let i = ladder.firstIndex(of: hobby.restart) {
            return i + 1 < ladder.count ? ladder[i + 1] : "open it and look at it for two minutes. that counts"
        }
        return ladder[0]
    }

    static func writeTold(_ hobby: Hobby) {
        ensureInterestsFormat()
        guard let vault = VaultLocator.openVault() else { return }
        let url = vault.appendingPathComponent("Home/Interests.md")
        var text = (try? String(contentsOf: url, encoding: .utf8)) ?? InterestsNote.template
        guard let a = text.range(of: "<!-- mycoto:steps -->"),
              let b = text.range(of: "<!-- /mycoto:steps -->"),
              a.upperBound <= b.lowerBound else { return }
        var lines = String(text[a.upperBound..<b.lowerBound])
            .split(separator: "\n", omittingEmptySubsequences: false)
            .map(String.init)
        let goal = hobby.yearlyGoal ?? ""
        let fresh = "- \(hobby.name) — \(goal) — \(hobby.restart)"
        var replaced = false
        for i in lines.indices {
            let lower = lines[i].lowercased()
            if lower.contains(hobby.id) || lower.contains(hobby.name.lowercased()) {
                lines[i] = fresh
                replaced = true
                break
            }
        }
        if !replaced { lines.append(fresh) }
        let body = lines.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }.joined(separator: "\n")
        text = String(text[..<a.upperBound]) + "\n" + body + "\n" + String(text[b.lowerBound...])
        try? text.write(to: url, atomically: true, encoding: .utf8)
    }

    private static func slice(_ text: String, start: String, end: String) -> String? {
        guard let a = text.range(of: start), let b = text.range(of: end), a.upperBound <= b.lowerBound else { return nil }
        return String(text[a.upperBound..<b.lowerBound])
    }

    private static func ensureInterestsFormat() {
        guard let vault = VaultLocator.openVault() else { return }
        let url = vault.appendingPathComponent("Home/Interests.md")
        var text = (try? String(contentsOf: url, encoding: .utf8)) ?? InterestsNote.template
        if text.contains("<!-- mycoto:steps -->") {
            return
        }
        let block = """

        ## This year, by hobby

        Optional. One line each, if you want a cleaner map than the annual plan:

        `- name — yearly goal — next tiny step`

        Mycoto also reads [[2026 plans]] even if you leave this blank.

        <!-- mycoto:steps -->
        <!-- /mycoto:steps -->
        """
        if let home = text.range(of: "[[Home]]") {
            text.insert(contentsOf: block + "\n", at: home.lowerBound)
        } else {
            text += block
        }
        try? text.write(to: url, atomically: true, encoding: .utf8)
    }
}
