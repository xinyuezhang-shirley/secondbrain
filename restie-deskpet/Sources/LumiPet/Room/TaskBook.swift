import Foundation

struct MycotoTask: Codable {
    var id: String
    var title: String
    var hobbyId: String?
    var done: Bool
    var skipped: Bool
    var at: TimeInterval
}

/// New tasks go to Obsidian (Tasks/Task Inbox.md). tasks.json is only a fallback with no vault.
/// She never writes EventKit.
final class TaskBook {
    static let shared = TaskBook()

    private(set) var tasks: [MycotoTask] = []

    init() { load() }

    var open: [MycotoTask] { tasks.filter { !$0.done && !$0.skipped } }

    func todayItems() -> [TodayItem] {
        let end = Calendar.current.date(bySettingHour: 21, minute: 0, second: 0, of: Date()) ?? Date()
        return open.map {
            TodayItem(id: $0.id, title: $0.title, at: end, kind: "task")
        }
    }

    @discardableResult
    func add(_ raw: String, hobbyId: String? = nil) -> MycotoTask? {
        var title = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        for lead in ["task:", "todo:", "do:"] {
            if title.lowercased().hasPrefix(lead) {
                title = String(title.dropFirst(lead.count)).trimmingCharacters(in: .whitespaces)
            }
        }
        guard title.count >= 2, title.count < 80 else { return nil }
        if ObsidianTasks.shared.capture(title) {
            return MycotoTask(id: "obsidian:\(title.lowercased())", title: title, hobbyId: hobbyId, done: false, skipped: false, at: Date().timeIntervalSince1970)
        }
        if let i = tasks.firstIndex(where: { $0.title.lowercased() == title.lowercased() && !$0.done }) {
            return tasks[i]
        }
        let task = MycotoTask(
            id: UUID().uuidString,
            title: title,
            hobbyId: hobbyId,
            done: false,
            skipped: false,
            at: Date().timeIntervalSince1970
        )
        tasks.append(task)
        save()
        return task
    }

    /// The task part of a chat line, if it reads like a task ("todo: x", "I need to x", "tasks: a, b").
    static func taskText(_ raw: String) -> String? {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let lower = text.lowercased()
        if lower.contains("?") { return nil }
        let leads = [
            "tasks:", "task:", "todo:", "to do:", "to-do:", "add task", "add a task", "new task",
            "remind me to ", "i need to ", "i have to ", "i've got to ", "ive got to ", "i gotta ",
            "need to ", "have to ", "gotta "
        ]
        for lead in leads {
            guard let range = lower.range(of: lead) else { continue }
            guard lower.distance(from: lower.startIndex, to: range.lowerBound) <= 12 else { continue }
            let offset = lower.distance(from: lower.startIndex, to: range.upperBound)
            let rest = String(text.dropFirst(offset))
                .trimmingCharacters(in: CharacterSet(charactersIn: " :-—"))
            return rest.count >= 2 ? rest : nil
        }
        return nil
    }

    func addList(_ raw: String) -> [MycotoTask] {
        raw.split(whereSeparator: { $0 == "\n" || $0 == ";" || $0 == "," })
            .compactMap { add(String($0)) }
    }

    func markSkipped(_ id: String) {
        guard let i = tasks.firstIndex(where: { $0.id == id }) else { return }
        tasks[i].skipped = true
        save()
    }

    func markDone(_ id: String) {
        guard let i = tasks.firstIndex(where: { $0.id == id }) else { return }
        tasks[i].done = true
        save()
    }

    private func load() {
        guard let data = try? Data(contentsOf: MycotoPaths.tasks),
              let decoded = try? JSONDecoder().decode([MycotoTask].self, from: data) else { return }
        tasks = decoded
    }

    private func save() {
        if let data = try? JSONEncoder().encode(tasks) {
            try? data.write(to: MycotoPaths.tasks, options: .atomic)
        }
    }
}
