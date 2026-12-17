import Foundation

/// Shirley's task list lives in Obsidian, the same list the Mycoto companion plugin shows:
/// today's column of Tasks/Weekly Tasks.md, plus Tasks/Task Inbox.md, plus anything in the
/// vault with a real 📅 due or ⏳ scheduled date. Undated checkboxes inside plan notes are
/// outlines, not tasks, and are ignored. Read-only, except new tasks go to Task Inbox.
final class ObsidianTasks {
    static let shared = ObsidianTasks()

    private(set) var tasks: [TodayItem] = []
    private var lastScan = Date.distantPast
    private var scanning = false

    /// Same exclusions as Home.md, plus annual/media plans (those feed her hobbies, not the to-do list).
    private static let skipPaths = [
        "templates/", "archive/", "copilot/", "miscellaneous/needs review/", "records/",
        "completed task archive", "tasks/someday", "tasks/promises", "plans/annual plans/", "plans/media plans/", "attachments/"
    ]
    private static let placeholders: Set<String> = [
        "add a task", "add another task", "task description", "an example with a real deadline",
        "a high-priority action", "a medium-priority action", "a low-priority action"
    ]

    static let weeklyPath = "Tasks/Weekly Tasks.md"
    static let inboxPath = "Tasks/Task Inbox.md"

    /// Today's load: today's Weekly Tasks column, undated inbox/weekly items, and anything due today or overdue.
    func today(now: Date = Date()) -> [TodayItem] {
        refresh()
        let cal = Calendar.current
        let start = cal.startOfDay(for: now)
        let end = cal.date(byAdding: .day, value: 1, to: start) ?? now
        return tasks.filter { item in
            if let due = item.due { return due < end }
            if let planned = item.planned { return planned >= start && planned < end }
            return true
        }
    }

    /// Planned or due after today, within the week. She knows about these but never says to skip them today.
    func later(now: Date = Date()) -> [TodayItem] {
        refresh()
        let cal = Calendar.current
        let end = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: now)) ?? now
        let horizon = cal.date(byAdding: .day, value: 7, to: end) ?? end
        return tasks.filter { item in
            guard let when = item.due ?? item.planned else { return false }
            return when >= end && when < horizon
        }
    }

    func refresh(force: Bool = false) {
        guard !scanning, force || Date().timeIntervalSince(lastScan) > 120 else { return }
        guard let vault = VaultLocator.openVault() else { return }
        scanning = true
        lastScan = Date()
        DispatchQueue.global(qos: .utility).async { [weak self] in
            let found = Self.scan(vault: vault)
            DispatchQueue.main.async {
                self?.tasks = found
                self?.scanning = false
            }
        }
    }

    /// Append "- [ ] title" to Task Inbox under "## Capture". Returns false when there is no vault.
    @discardableResult
    func capture(_ title: String) -> Bool {
        guard let vault = VaultLocator.openVault() else { return false }
        let url = vault.appendingPathComponent("Tasks/Task Inbox.md")
        guard var text = try? String(contentsOf: url, encoding: .utf8) else { return false }
        let line = "- [ ] \(title)"
        if text.contains(line) { return true }
        if let marker = text.range(of: "<!-- Add your tasks here. -->") {
            text.insert(contentsOf: "\n" + line, at: marker.upperBound)
        } else if let heading = text.range(of: "## Capture") {
            let lineEnd = text[heading.upperBound...].firstIndex(of: "\n") ?? text.endIndex
            text.insert(contentsOf: "\n\n" + line, at: lineEnd)
        } else {
            text += "\n" + line + "\n"
        }
        guard (try? text.write(to: url, atomically: true, encoding: .utf8)) != nil else { return false }
        refresh(force: true)
        return true
    }

    // MARK: - Scan

    private static func scan(vault: URL) -> [TodayItem] {
        let fm = FileManager.default
        guard let walker = fm.enumerator(at: vault, includingPropertiesForKeys: [.fileSizeKey], options: [.skipsHiddenFiles]) else {
            return []
        }
        var out: [TodayItem] = []
        while let url = walker.nextObject() as? URL {
            let rel = url.path.replacingOccurrences(of: vault.path + "/", with: "")
            let lower = rel.lowercased()
            if url.hasDirectoryPath {
                if skipPaths.contains(where: { (lower + "/").hasPrefix($0) }) { walker.skipDescendants() }
                continue
            }
            guard url.pathExtension.lowercased() == "md", rel != "Home.md" else { continue }
            if skipPaths.contains(where: { lower.contains($0) }) { continue }
            if let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 1_000_000 { continue }
            guard let text = try? String(contentsOf: url, encoding: .utf8), text.contains("[ ]") else { continue }
            let listNote = rel == weeklyPath || rel == inboxPath
            out += parse(text, note: url.deletingPathExtension().lastPathComponent, path: rel)
                .filter { listNote || $0.due != nil || $0.planned != nil }
        }
        var seen = Set<String>()
        return out.filter { seen.insert($0.title.lowercased()).inserted }
    }

    static func parse(_ text: String, note: String, path: String) -> [TodayItem] {
        var out: [TodayItem] = []
        var fenced = false
        var tableHeader: [String] = []
        for raw in text.components(separatedBy: "\n") {
            let line = raw.trimmingCharacters(in: .whitespaces)
            let unquoted = line.hasPrefix(">") ? String(line.drop { $0 == ">" || $0 == " " }) : line
            if unquoted.hasPrefix("```") || unquoted.hasPrefix("~~~") { fenced.toggle(); continue }
            if fenced || line.hasPrefix("<!--") { continue }

            if line.hasPrefix("|") {
                let cells = splitRow(line)
                if !line.contains("[ ]") {
                    if !cells.allSatisfy({ $0.allSatisfy { "-: ".contains($0) } }) { tableHeader = cells }
                    continue
                }
                for (i, cell) in cells.enumerated() {
                    let column = i < tableHeader.count ? tableHeader[i] : ""
                    let planned = path == weeklyPath ? weekday(column) : nil
                    for bit in cell.components(separatedBy: "<br>") {
                        if var item = task(bit, note: column.isEmpty || planned != nil ? note : "\(note) · \(column)", path: path) {
                            if item.planned == nil { item.planned = planned }
                            out.append(item)
                        }
                    }
                }
                continue
            }
            tableHeader = []
            // Top-level tasks only; indented sub-steps stay with their parent.
            if raw.hasPrefix("\t") || raw.hasPrefix("  ") { continue }
            if let item = task(line, note: note, path: path) { out.append(item) }
        }
        return out
    }

    private static func task(_ raw: String, note: String, path: String) -> TodayItem? {
        var t = raw.trimmingCharacters(in: .whitespaces)
        guard let open = t.range(of: #"^[-*+]\s+\[ \]\s*"#, options: .regularExpression) else { return nil }
        t.removeSubrange(open)
        let lowerAll = t.lowercased()
        if lowerAll.contains("#someday") { return nil }
        let due = date(after: "📅", in: t)
        let scheduled = date(after: "⏳", in: t)
        var priority = 0
        if t.contains("🔺") || t.contains("⏫") { priority = 2 }
        else if t.contains("🔼") { priority = 1 }
        else if t.contains("🔽") || t.contains("⏬") { priority = -1 }
        for pattern in [#"[📅⏳🛫✅➕❌]\s*\d{4}-\d{2}-\d{2}"#, #"🔁[^📅⏳🛫✅]*"#, #"[🔺⏫🔼🔽⏬]"#, #"\^[\w-]+\s*$"#, #"(^|\s)#[^\s#]+"#] {
            t = t.replacingOccurrences(of: pattern, with: " ", options: .regularExpression)
        }
        t = t.replacingOccurrences(of: #"\[\[([^\]|]+\|)?([^\]]+)\]\]"#, with: "$2", options: .regularExpression)
        t = t.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        guard t.count >= 2, !placeholders.contains(t.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: ". "))) else { return nil }
        let cal = Calendar.current
        let tonight = cal.date(bySettingHour: 21, minute: 0, second: 0, of: Date()) ?? Date()
        return TodayItem(
            id: "obsidian:\(path):\(t.lowercased())",
            title: t,
            at: due ?? scheduled ?? tonight,
            kind: "obsidian",
            due: due,
            note: note,
            priority: priority,
            planned: scheduled
        )
    }

    private static func splitRow(_ line: String) -> [String] {
        var cells = line.components(separatedBy: "|").map { $0.trimmingCharacters(in: .whitespaces) }
        if cells.first == "" { cells.removeFirst() }
        if cells.last == "" { cells.removeLast() }
        return cells
    }

    private static func date(after marker: String, in text: String) -> Date? {
        guard let r = text.range(of: marker + #"\s*\d{4}-\d{2}-\d{2}"#, options: .regularExpression) else { return nil }
        let digits = text[r].drop { !$0.isNumber }
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        f.locale = Locale(identifier: "en_US_POSIX")
        guard let day = f.date(from: String(digits)) else { return nil }
        return Calendar.current.date(bySettingHour: 21, minute: 0, second: 0, of: day)
    }

    /// "Tuesday" column in Weekly Tasks → that day this week (weeks start Sunday, like the table).
    private static func weekday(_ header: String) -> Date? {
        let names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
        guard let index = names.firstIndex(of: header.lowercased().trimmingCharacters(in: .whitespaces)) else { return nil }
        let cal = Calendar.current
        let today = cal.startOfDay(for: Date())
        let offset = index - (cal.component(.weekday, from: today) - 1)
        guard let day = cal.date(byAdding: .day, value: offset, to: today) else { return nil }
        return cal.date(bySettingHour: 21, minute: 0, second: 0, of: day)
    }
}
