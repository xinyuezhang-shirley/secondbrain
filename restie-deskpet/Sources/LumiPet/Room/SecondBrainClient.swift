import Foundation
import Darwin

struct SharedBrainGoal {
    let id: String, title: String, status: String, note: String
    let objective: String?
    var kind = "outcome", progress = "", nextStep = "", deliverable = ""
    var steps: [(key: String, title: String, done: Bool)] = []
}
struct SharedBrainActivity {
    let id: String, title: String, mode: String, status: String
    let minutes: Int
    let target: String?
    var headline = "", reason = "", lane = "curiosity", resource = ""
    var cover: String? = nil
}
struct SharedBrainSnapshot {
    let generatedAt: String, paused: Bool
    let goals: [SharedBrainGoal], activities: [SharedBrainActivity]
    let hobbies: [(id: String, title: String, status: String)]
    let interests: [String], accomplishments: [String]
}

/// No local personal-memory file. Reads the core snapshot and publishes new event files only.
final class SecondBrainClient {
    private let vault: () -> URL?
    private(set) var snapshot: SharedBrainSnapshot?
    private(set) var cached = false
    private(set) var error: String?
    private var pending: [String: (event: [String: Any], id: String)] = [:]
    private(set) var recorded = Set<String>()
    init(vault: @escaping () -> URL?) { self.vault = vault }

    @discardableResult
    func refresh(now: Date = Date()) -> SharedBrainSnapshot? {
        guard let root = vault() else { cached = snapshot != nil; error = "Choose an Obsidian vault first."; return snapshot }
        do {
            let file = root.appendingPathComponent("Personal System/Context/context.json")
            try safe(file, under: root)
            let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
            guard size <= 2_000_000 else { throw Self.failure("Context file is too large.") }
            let data = try Data(contentsOf: file)
            snapshot = try Self.decode(data, now: now)
            cached = false; error = nil
        } catch { cached = snapshot != nil; self.error = snapshot == nil ? "Open Second Brain to create a shared snapshot." : "Showing the last readable snapshot." }
        return snapshot
    }

    static func decode(_ data: Data, now: Date = Date()) throws -> SharedBrainSnapshot {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              object["schema_version"] as? Int == 1,
              let at = object["generated_at"] as? String, parseDate(at) != nil,
              let paused = object["paused"] as? Bool,
              let goalRows = object["goals"] as? [[String: Any]],
              let activityRows = object["what_next"] as? [[String: Any]] else { throw failure("Unsupported context snapshot.") }
        let calendar = Calendar.current
        let year = calendar.component(.year, from: now), month = calendar.component(.month, from: now)
        let goals: [SharedBrainGoal] = goalRows.compactMap { g in
            guard let id = g["id"] as? String, validID(id, prefix: "goal"),
                  g["sensitive"] as? Bool != true, let title = g["title"] as? String else { return nil }
            let months = g["months"] as? [[String: Any]] ?? []
            let goalYear = g["year"] as? Int ?? 0
            let current = goalYear == year ? months.first { $0["month"] as? Int == month } : goalYear > year ? months.first : nil
            let objective = (current?["objective"] as? String).map { (goalYear > year ? "Upcoming: " : "This month: ") + $0 }
            var result = SharedBrainGoal(id: id, title: title, status: g["status"] as? String ?? "active", note: g["note"] as? String ?? "", objective: objective)
            result.kind = g["type"] as? String ?? "outcome";result.progress = g["progress"] as? String ?? ""
            let done = g["completed_milestones"] as? [String] ?? []
            result.steps = (current?["exercises"] as? [String] ?? []).map { title in let key = "\(current?["month"] as? Int ?? 0):" + title.trimmingCharacters(in: .whitespacesAndNewlines);return (key,title,done.contains(key)) }
            // Prefer the one "next small piece" Second Brain computed, so every app shows the same step.
            if let piece = g["next_piece"] as? [String: Any], piece["source"] as? String != "none", let text = piece["text"] as? String, !text.isEmpty {
                result.nextStep = text
            } else {
                result.nextStep = g["next_step"] as? String ?? result.steps.first(where: { !$0.done })?.title ?? ""
            }
            result.deliverable = current?["deliverable"] as? String ?? ""
            return result
        }
        let allowed = Set(goals.map(\.id))
        let activities: [SharedBrainActivity] = paused ? [] : activityRows.compactMap { a in
            guard let id = a["id"] as? String, validID(id, prefix: "act"),
                  a["sensitive"] as? Bool != true, let title = a["title"] as? String,
                  let minutes = a["minutes"] as? Int, minutes > 0,
                  (a["related_goals"] as? [String] ?? []).allSatisfy({ allowed.contains($0) }) else { return nil }
            var result = SharedBrainActivity(id: id, title: title, mode: a["mode"] as? String ?? "surprise", status: a["status"] as? String ?? "suggested", minutes: minutes, target: a["target"] as? String)
            result.headline = a["headline"] as? String ?? ""
            result.reason = a["reason"] as? String ?? "";result.lane = a["lane"] as? String ?? ((a["related_goals"] as? [String] ?? []).isEmpty ? "curiosity" : "goal")
            result.resource = a["resource_title"] as? String ?? "";result.cover = a["cover"] as? String
            return result
        }
        let hobbies = (object["hobbies"] as? [[String: Any]] ?? []).compactMap { h -> (id: String, title: String, status: String)? in
            guard h["sensitive"] as? Bool != true, let id = h["id"] as? String, validID(id, prefix: "hobby"), let title = h["title"] as? String else { return nil }
            return (id, title, h["status"] as? String ?? "curious")
        }
        let interests = (object["interests"] as? [[String: Any]] ?? []).filter { $0["sensitive"] as? Bool != true }.compactMap { $0["statement"] as? String }
        let accomplishments = (object["accomplishments"] as? [[String: Any]] ?? []).filter { $0["sensitive"] as? Bool != true }.suffix(5).compactMap { $0["title"] as? String }
        return SharedBrainSnapshot(generatedAt: at, paused: paused, goals: goals, activities: activities, hobbies: hobbies, interests: interests, accomplishments: accomplishments)
    }

    func choices(minutes: Int, mode: String) -> [SharedBrainActivity] {
        guard let s = refresh(), !s.paused else { return [] }
        return Array(s.activities.filter { (minutes == 0 || $0.minutes <= minutes) && (mode == "surprise" || $0.mode == mode) && !recorded.contains($0.id) }.prefix(5))
    }

    @discardableResult
    func record(activity: SharedBrainActivity, outcome: String, now: Date = Date()) throws -> URL {
        guard ["accepted", "dismissed", "completed"].contains(outcome),
              refresh()?.activities.contains(where: { $0.id == activity.id }) == true else { throw Self.failure("Activity is no longer available.") }
        let key = activity.id + ":" + outcome
        if pending[key] == nil {
            let identifier = Self.ulid(now: now)
            let data: [String: Any] = outcome == "accepted" ? [:] : ["feedback": outcome == "completed" ? "done" : "not_today"]
            pending[key] = (["schema_version": 1, "id": identifier, "app": "restie-deskpet", "type": "activity." + outcome, "at": Self.iso(now), "ref": activity.id, "data": data], identifier)
        }
        let result = try publish(pending[key]!.event)
        if outcome != "accepted" { recorded.insert(activity.id) }
        return result
    }

    @discardableResult
    func hobbyStatus(id: String, status: String, now: Date = Date()) throws -> URL {
        guard refresh()?.hobbies.contains(where: { $0.id == id }) == true,
              ["active", "curious", "dormant", "paused_on_purpose", "seasonal", "retired"].contains(status) else { throw Self.failure("Unknown hobby or status.") }
        return try publish(["schema_version": 1, "id": Self.ulid(now: now), "app": "restie-deskpet", "type": "hobby.status_changed", "at": Self.iso(now), "ref": id, "data": ["status": status]])
    }

    func nextStep(goal: String, text: String) throws {
        guard text.count <= 500, refresh()?.goals.contains(where: { $0.id == goal }) == true else { throw Self.failure("Invalid next step.") }
        _ = try publish(["schema_version": 1,"id": Self.ulid(),"app":"restie-deskpet","type":"goal.next_step_set","at": Self.iso(Date()),"ref": goal,"data":["next_step":text]])
    }
    func completeMilestone(goal: SharedBrainGoal, key: String) throws {
        guard goal.steps.contains(where: { $0.key == key && !$0.done }) else { throw Self.failure("Unknown or already completed step.") }
        let pendingKey = goal.id + ":" + key
        if pending[pendingKey] == nil { let id = Self.ulid();pending[pendingKey] = (["schema_version": 1, "id": id, "app": "restie-deskpet", "type": "goal.milestone_completed", "at": Self.iso(Date()), "ref": goal.id, "data": ["milestone": key]],id) }
        _ = try publish(pending[pendingKey]!.event)
    }
    func localCover(_ path: String?) -> URL? {
        guard let path, path.hasPrefix("Attachments/Covers/"), let root = vault() else { return nil }
        let url = root.appendingPathComponent(path);do { try safe(url,under: root);return url } catch { return nil }
    }

    func contextText() -> String? {
        guard let s = refresh() else { return nil }
        var lines = ["Shared Second Brain context (\(s.generatedAt)). Use this as the source of personal preferences and goals; do not infer personal facts from fiction."]
        lines += s.interests.prefix(12).map { "Interest: \($0)" }
        lines += s.goals.prefix(8).map { "Goal: \($0.title)" + ($0.objective.map { " — \($0)" } ?? "") }
        lines += s.hobbies.prefix(10).map { "Hobby: \($0.title) (\($0.status))" }
        lines += s.accomplishments.map { "Recent accomplishment: \($0)" }
        lines.append(s.paused ? "Suggestions are paused." : "Only suggest activities when explicitly asked. Rest is valid. Do not add deadlines or guilt to hobbies.")
        return lines.joined(separator: "\n")
    }

    private func publish(_ event: [String: Any]) throws -> URL {
        guard let root = vault(), let id = event["id"] as? String, let at = event["at"] as? String else { throw Self.failure("No vault selected.") }
        let relative = "Personal System/Events/restie-deskpet/" + String(at.prefix(10))
        var current = root
        for component in relative.split(separator: "/") {
            current.appendPathComponent(String(component))
            try safe(current, under: root)
            var isDirectory: ObjCBool = false
            if !FileManager.default.fileExists(atPath: current.path, isDirectory: &isDirectory) {
                do { try FileManager.default.createDirectory(at: current, withIntermediateDirectories: false) }
                catch {
                    guard FileManager.default.fileExists(atPath: current.path, isDirectory: &isDirectory), isDirectory.boolValue else { throw error }
                }
            } else if !isDirectory.boolValue { throw Self.failure("Event parent is not a directory.") }
            try safe(current, under: root)
        }
        let target = current.appendingPathComponent(id + ".json")
        try safe(target, under: root)
        let bytes = try JSONSerialization.data(withJSONObject: event, options: [.sortedKeys, .prettyPrinted])
        let temporary = current.appendingPathComponent(id + "." + UUID().uuidString + ".tmp")
        try bytes.write(to: temporary, options: .withoutOverwriting)
        defer { try? FileManager.default.removeItem(at: temporary) }
        let handle = try FileHandle(forWritingTo: temporary);try handle.synchronize();try handle.close()
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: temporary.path)
        if Darwin.link(temporary.path, target.path) != 0 {
            guard errno == EEXIST, try Data(contentsOf: target) == bytes else { throw Self.failure("Event publication failed; the original file was preserved.") }
        }
        return target
    }

    private func safe(_ file: URL, under root: URL) throws {
        let resolvedRoot = root.resolvingSymlinksInPath().standardizedFileURL.path
        let resolved = file.resolvingSymlinksInPath().standardizedFileURL.path
        guard resolved.hasPrefix(resolvedRoot + "/") else { throw Self.failure("Unsafe shared-data path.") }
        if (try? file.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink) == true { throw Self.failure("Symlinked shared-data path.") }
    }
    static func validID(_ value: String, prefix: String) -> Bool { value.range(of: "^" + prefix + "-[A-Za-z0-9_-]+$", options: .regularExpression) != nil }
    static func parseDate(_ value: String) -> Date? { let f = ISO8601DateFormatter();f.formatOptions = [.withInternetDateTime, .withFractionalSeconds];return f.date(from: value) ?? ISO8601DateFormatter().date(from: value) }
    static func iso(_ date: Date) -> String { ISO8601DateFormatter().string(from: date) }
    static func failure(_ message: String) -> NSError { NSError(domain: "SecondBrain", code: 1, userInfo: [NSLocalizedDescriptionKey: message]) }
    static func ulid(now: Date = Date()) -> String {
        let alphabet = Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")
        var stamp = UInt64(max(0, now.timeIntervalSince1970 * 1000)), prefix = ""
        for _ in 0..<10 { prefix.insert(alphabet[Int(stamp & 31)], at: prefix.startIndex);stamp >>= 5 }
        return prefix + String((0..<16).map { _ in alphabet[Int.random(in: 0..<32)] })
    }
}
