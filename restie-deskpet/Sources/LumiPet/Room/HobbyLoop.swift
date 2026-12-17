import Foundation

/// The Restie loop: commit → nudge → do → check in → capture → adjust → see progress.
/// Words used everywhere: Goal (the big thing), Checkpoints (3–5 milestones), Tiny steps (this week's promises).

enum LoopHobbyKind: String, Codable {
    case goal, keep
}

enum LoopHobbyStatus: String, Codable {
    case active, someday, letGo
}

struct LoopCheckpoint: Codable {
    var id: String
    var title: String
    var doneAt: TimeInterval?
}

struct LoopHobby: Codable {
    var id: String
    var name: String
    var kind: LoopHobbyKind
    var goal: String?
    var why: String?
    var checkpoints: [LoopCheckpoint]
    var startedAt: TimeInterval
    var status: LoopHobbyStatus
    var lastDoneAt: TimeInterval?
    var lastPlanAskedAt: TimeInterval?

    var nextCheckpoint: LoopCheckpoint? { checkpoints.first { $0.doneAt == nil } }
}

enum LoopPromiseState: String, Codable {
    case open, done, someday, letGo
}

struct LoopPromise: Codable {
    var id: String
    var hobbyId: String
    var step: String
    var when: TimeInterval
    var state: LoopPromiseState
    var createdAt: TimeInterval
    var notYet: Int
    var lastAskedAt: TimeInterval?
    var remindedAt: TimeInterval?
    var progress: Int
    var doneAt: TimeInterval?

    var date: Date { Date(timeIntervalSince1970: when) }
}

struct LoopLogEntry: Codable {
    var hobbyId: String
    var text: String
    var kind: String // done, progress, checkpoint, session
    var at: TimeInterval
}

private struct LoopStore: Codable {
    var hobbies: [LoopHobby] = []
    var promises: [LoopPromise] = []
    var log: [LoopLogEntry] = []
    var onboarded = false
}

final class HobbyLoop {
    static let shared = HobbyLoop()
    static let promiseCap = 3

    static let changed = Notification.Name("mycoto.loop.changed")

    private var store = LoopStore()

    private init() { load() }

    var onboarded: Bool {
        get { store.onboarded }
        set { store.onboarded = newValue; save() }
    }

    var hobbies: [LoopHobby] { store.hobbies.filter { $0.status == .active } }
    var someday: [LoopHobby] { store.hobbies.filter { $0.status == .someday } }
    var allHobbies: [LoopHobby] { store.hobbies.filter { $0.status != .letGo } }
    var log: [LoopLogEntry] { store.log }

    /// This week's promises: open tiny steps, soonest first. Open ones carry over between weeks.
    var thisWeek: [LoopPromise] {
        store.promises.filter { $0.state == .open }.sorted { $0.when < $1.when }
    }

    var canPromise: Bool { thisWeek.count < Self.promiseCap }

    func recentlyDone(limit: Int) -> [LoopPromise] {
        Array(store.promises.filter { $0.state == .done }.sorted { ($0.doneAt ?? 0) > ($1.doneAt ?? 0) }.prefix(limit))
    }

    func hobby(_ id: String) -> LoopHobby? { store.hobbies.first { $0.id == id } }
    func promise(_ id: String) -> LoopPromise? { store.promises.first { $0.id == id } }
    func openPromise(for hobbyId: String) -> LoopPromise? { thisWeek.first { $0.hobbyId == hobbyId } }

    // MARK: - Commit

    @discardableResult
    func addHobby(name: String, kind: LoopHobbyKind, goal: String?, why: String?, checkpoints: [String]) -> LoopHobby {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if let i = store.hobbies.firstIndex(where: { $0.name.lowercased() == clean.lowercased() }) {
            store.hobbies[i].status = .active
            store.hobbies[i].kind = kind
            if let goal { store.hobbies[i].goal = goal }
            if let why { store.hobbies[i].why = why }
            if !checkpoints.isEmpty { store.hobbies[i].checkpoints = checkpoints.map(Self.checkpoint) }
            save()
            return store.hobbies[i]
        }
        let hobby = LoopHobby(
            id: UUID().uuidString,
            name: clean,
            kind: kind,
            goal: goal,
            why: why,
            checkpoints: checkpoints.map(Self.checkpoint),
            startedAt: Date().timeIntervalSince1970,
            status: .active
        )
        store.hobbies.append(hobby)
        save()
        // Her own version of it starts too.
        HobbyBook.shared.learn(clean, source: .told)
        return hobby
    }

    func updateHobby(_ id: String, goal: String?, why: String?, checkpoints: [String]?) {
        guard let i = store.hobbies.firstIndex(where: { $0.id == id }) else { return }
        if let goal {
            let clean = goal.trimmingCharacters(in: .whitespacesAndNewlines)
            store.hobbies[i].goal = clean.isEmpty ? nil : clean
            store.hobbies[i].kind = clean.isEmpty ? .keep : .goal
        }
        if let why { store.hobbies[i].why = why }
        if let checkpoints {
            let done = store.hobbies[i].checkpoints.filter { $0.doneAt != nil }
            let fresh = checkpoints.filter { title in !done.contains { $0.title == title } }.map(Self.checkpoint)
            store.hobbies[i].checkpoints = done + fresh
        }
        save()
    }

    /// "the characters" → "characters". Promises and the Obsidian note pick up the new name.
    func rename(_ id: String, to name: String) {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty, let i = store.hobbies.firstIndex(where: { $0.id == id }) else { return }
        store.hobbies[i].name = clean
        save()
    }

    /// Replace the open checkpoints in this order (done ones stay first, untouched).
    /// Items with an id keep it; new ones get one.
    func setOpenCheckpoints(_ id: String, _ items: [(id: String?, title: String)]) {
        guard let i = store.hobbies.firstIndex(where: { $0.id == id }) else { return }
        let done = store.hobbies[i].checkpoints.filter { $0.doneAt != nil }
        let open = items.compactMap { item -> LoopCheckpoint? in
            let title = item.title.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !title.isEmpty else { return nil }
            return LoopCheckpoint(id: item.id ?? UUID().uuidString, title: title, doneAt: nil)
        }
        store.hobbies[i].checkpoints = done + open
        if !open.isEmpty, store.hobbies[i].kind == .keep, store.hobbies[i].goal != nil { store.hobbies[i].kind = .goal }
        save()
    }

    @discardableResult
    func commit(hobbyId: String, step: String, when: Date) -> LoopPromise? {
        guard canPromise else { return nil }
        let promise = LoopPromise(
            id: UUID().uuidString,
            hobbyId: hobbyId,
            step: step.trimmingCharacters(in: .whitespacesAndNewlines),
            when: when.timeIntervalSince1970,
            state: .open,
            createdAt: Date().timeIntervalSince1970,
            notYet: 0,
            progress: 0
        )
        store.promises.append(promise)
        if let i = store.hobbies.firstIndex(where: { $0.id == hobbyId }) {
            store.hobbies[i].lastPlanAskedAt = Date().timeIntervalSince1970
        }
        save()
        return promise
    }

    // MARK: - Nudge and check in

    /// Planned time has passed and she has not asked today. At most once a day per promise.
    func checkInDue(now: Date = Date()) -> LoopPromise? {
        let today = LifeMemory.dayStamp(now)
        return thisWeek.first { promise in
            guard promise.when <= now.timeIntervalSince1970 else { return false }
            guard let asked = promise.lastAskedAt else { return true }
            return LifeMemory.dayStamp(Date(timeIntervalSince1970: asked)) != today
        }
    }

    /// Planned time just arrived and no reminder went out yet.
    func reminderDue(now: Date = Date()) -> LoopPromise? {
        let t = now.timeIntervalSince1970
        return thisWeek.first { $0.remindedAt == nil && $0.when <= t && t - $0.when < 3 * 3600 }
    }

    func markAsked(_ id: String) { mutate(id) { $0.lastAskedAt = Date().timeIntervalSince1970 } }
    func markReminded(_ id: String) { mutate(id) { $0.remindedAt = Date().timeIntervalSince1970 } }

    // MARK: - Outcomes

    /// Did it: the note comes off and the hobby log updates.
    func didIt(_ id: String) {
        guard let promise = promise(id) else { return }
        mutate(id) {
            $0.state = .done
            $0.doneAt = Date().timeIntervalSince1970
        }
        record(promise.hobbyId, promise.step, kind: "done")
    }

    /// Unchecked in Obsidian: back on the board.
    func reopen(_ id: String) {
        mutate(id) {
            $0.state = .open
            $0.doneAt = nil
        }
    }

    /// Made progress: the note stays, the progress is logged.
    func madeProgress(_ id: String) {
        guard let promise = promise(id) else { return }
        mutate(id) {
            $0.progress += 1
            $0.lastAskedAt = Date().timeIntervalSince1970
        }
        record(promise.hobbyId, promise.step, kind: "progress")
    }

    /// Returns how many "not yet"s this promise has now.
    @discardableResult
    func notYet(_ id: String) -> Int {
        mutate(id) {
            $0.notYet += 1
            $0.lastAskedAt = Date().timeIntervalSince1970
        }
        return promise(id)?.notYet ?? 0
    }

    func move(_ id: String, to date: Date) {
        mutate(id) {
            $0.when = date.timeIntervalSince1970
            $0.remindedAt = nil
        }
    }

    func shrink(_ id: String, to step: String) {
        mutate(id) { $0.step = step }
    }

    func keepTrying(_ id: String, until date: Date) {
        mutate(id) {
            $0.notYet = 0
            $0.when = date.timeIntervalSince1970
            $0.remindedAt = nil
        }
    }

    /// Save for later: the hobby moves off the corkboard to Someday.
    func saveForLater(promiseId: String) {
        guard let promise = promise(promiseId) else { return }
        mutate(promiseId) { $0.state = .someday }
        setStatus(promise.hobbyId, .someday)
    }

    func saveForLater(hobbyId: String) {
        for p in thisWeek where p.hobbyId == hobbyId { mutate(p.id) { $0.state = .someday } }
        setStatus(hobbyId, .someday)
    }

    /// Let it go: archived kindly. It can come back.
    func letGo(promiseId: String) {
        guard let promise = promise(promiseId) else { return }
        mutate(promiseId) { $0.state = .letGo }
        setStatus(promise.hobbyId, .letGo)
    }

    func letGo(hobbyId: String) {
        for p in thisWeek where p.hobbyId == hobbyId { mutate(p.id) { $0.state = .letGo } }
        setStatus(hobbyId, .letGo)
    }

    func bringBack(_ hobbyId: String) { setStatus(hobbyId, .active) }

    func dropPromise(_ id: String) { mutate(id) { $0.state = .letGo } }

    /// Marks the next checkpoint reached. Returns it, or nil if there was none.
    @discardableResult
    func reachCheckpoint(_ hobbyId: String) -> LoopCheckpoint? {
        guard let i = store.hobbies.firstIndex(where: { $0.id == hobbyId }),
              let j = store.hobbies[i].checkpoints.firstIndex(where: { $0.doneAt == nil }) else { return nil }
        store.hobbies[i].checkpoints[j].doneAt = Date().timeIntervalSince1970
        let reached = store.hobbies[i].checkpoints[j]
        save()
        record(hobbyId, reached.title, kind: "checkpoint")
        return reached
    }

    func logSession(hobbyId: String, minutes: Int) {
        record(hobbyId, "\(minutes) minutes with Mycoto", kind: "session")
    }

    func markPlanAsked(_ hobbyId: String) {
        guard let i = store.hobbies.firstIndex(where: { $0.id == hobbyId }) else { return }
        store.hobbies[i].lastPlanAskedAt = Date().timeIntervalSince1970
        save()
    }

    // MARK: - Progress

    func entries(for hobbyId: String) -> [LoopLogEntry] {
        store.log.filter { $0.hobbyId == hobbyId }.reversed()
    }

    /// For "keep it in my life" hobbies: no streaks, just how often.
    func sessionsThisMonth(_ hobbyId: String) -> Int {
        let cal = Calendar.current
        let now = Date()
        return store.log.filter {
            $0.hobbyId == hobbyId && ($0.kind == "done" || $0.kind == "session" || $0.kind == "progress")
                && cal.isDate(Date(timeIntervalSince1970: $0.at), equalTo: now, toGranularity: .month)
        }.count
    }

    /// The hobby you logged most recently, for her to act out.
    var mostRecent: LoopHobby? {
        guard let last = store.log.last(where: { $0.kind != "checkpoint" }),
              Date().timeIntervalSince1970 - last.at < 36 * 3600 else { return nil }
        return hobby(last.hobbyId)
    }

    /// Active hobbies with no open promise, not asked about today. Used for next-step planning.
    func needsPlan(now: Date = Date()) -> LoopHobby? {
        guard canPromise else { return nil }
        let today = LifeMemory.dayStamp(now)
        return hobbies.first { hobby in
            guard openPromise(for: hobby.id) == nil else { return false }
            if let asked = hobby.lastPlanAskedAt {
                if LifeMemory.dayStamp(Date(timeIntervalSince1970: asked)) == today { return false }
                if now.timeIntervalSince1970 - asked < 2 * 86400 { return false }
            }
            return true
        }
    }

    // MARK: - Words

    static func whenLabel(_ date: Date, now: Date = Date()) -> String {
        let cal = Calendar.current
        let f = DateFormatter()
        let hour = cal.component(.hour, from: date)
        let minute = cal.component(.minute, from: date)
        let time: String = {
            let h = hour % 12 == 0 ? 12 : hour % 12
            return minute == 0 ? "\(h)\(hour < 12 ? "am" : "pm")" : "\(h):\(String(format: "%02d", minute))\(hour < 12 ? "am" : "pm")"
        }()
        if cal.isDate(date, inSameDayAs: now) { return hour >= 17 ? "tonight" : "today \(time)" }
        if let tomorrow = cal.date(byAdding: .day, value: 1, to: now), cal.isDate(date, inSameDayAs: tomorrow) {
            return "tomorrow"
        }
        if isMissed(date, now: now) { return "was \(dayName(date))" }
        f.dateFormat = "EEE"
        return f.string(from: date).lowercased()
    }

    /// Planned for a day that's already over.
    static func isMissed(_ date: Date, now: Date = Date()) -> Bool {
        date < Calendar.current.startOfDay(for: now)
    }

    static func dayName(_ date: Date, now: Date = Date()) -> String {
        let cal = Calendar.current
        if let yesterday = cal.date(byAdding: .day, value: -1, to: now), cal.isDate(date, inSameDayAs: yesterday) { return "yesterday" }
        let f = DateFormatter()
        f.dateFormat = "EEEE"
        return f.string(from: date).lowercased()
    }

    /// That day, at the same time of day as the original promise.
    static func onDay(_ day: Date, keepingTimeOf original: Date) -> Date {
        let cal = Calendar.current
        let h = cal.component(.hour, from: original), m = cal.component(.minute, from: original)
        return cal.date(bySettingHour: h, minute: m, second: 0, of: day) ?? day
    }

    static func ago(_ stamp: TimeInterval?, now: Date = Date()) -> String {
        guard let stamp else { return "not yet" }
        let cal = Calendar.current
        let days = cal.dateComponents([.day], from: cal.startOfDay(for: Date(timeIntervalSince1970: stamp)), to: cal.startOfDay(for: now)).day ?? 0
        switch days {
        case ..<1: return "today"
        case 1: return "yesterday"
        default: return "\(days) days ago"
        }
    }

    /// Tonight / Tomorrow / This weekend → a concrete time.
    static func date(for choice: String, now: Date = Date()) -> Date {
        let cal = Calendar.current
        func at(_ day: Date, _ hour: Int) -> Date {
            cal.date(bySettingHour: hour, minute: 0, second: 0, of: day) ?? day
        }
        switch choice {
        case "tonight":
            let tonight = at(now, 19)
            return tonight > now ? tonight : now.addingTimeInterval(30 * 60)
        case "tomorrow":
            return at(cal.date(byAdding: .day, value: 1, to: now) ?? now, 19)
        case "weekend":
            // Weekdays → Saturday. Saturday → today, or Sunday once the afternoon is gone.
            // Sunday → today, or next Saturday once the afternoon is gone.
            let weekday = cal.component(.weekday, from: now) // 1 = Sunday, 7 = Saturday
            let todayAfternoon = at(now, 14)
            let ahead: Int
            switch weekday {
            case 7: ahead = todayAfternoon > now ? 0 : 1
            case 1: ahead = todayAfternoon > now ? 0 : 6
            default: ahead = 7 - weekday
            }
            return at(cal.date(byAdding: .day, value: ahead, to: now) ?? now, 14)
        default:
            return at(cal.date(byAdding: .day, value: 1, to: now) ?? now, 19)
        }
    }

    /// "thu 7pm", "tomorrow at 8", "in 2 hours" → a date, if it reads like one.
    static func parseTime(_ text: String, now: Date = Date()) -> Date? {
        let lower = text.lowercased()
        if lower.contains("tonight") { return date(for: "tonight", now: now) }
        if lower.contains("weekend") { return date(for: "weekend", now: now) }
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.date.rawValue) else { return nil }
        let range = NSRange(text.startIndex..., in: text)
        guard var found = detector.firstMatch(in: text, options: [], range: range)?.date else { return nil }
        if found < now, let next = Calendar.current.date(byAdding: .day, value: 7, to: found) { found = next }
        return found
    }

    // MARK: - Storage

    private static func checkpoint(_ title: String) -> LoopCheckpoint {
        LoopCheckpoint(id: UUID().uuidString, title: title.trimmingCharacters(in: .whitespacesAndNewlines), doneAt: nil)
    }

    private func record(_ hobbyId: String, _ text: String, kind: String) {
        let now = Date().timeIntervalSince1970
        store.log.append(LoopLogEntry(hobbyId: hobbyId, text: text, kind: kind, at: now))
        if store.log.count > 400 { store.log.removeFirst(store.log.count - 400) }
        if kind != "checkpoint", let i = store.hobbies.firstIndex(where: { $0.id == hobbyId }) {
            store.hobbies[i].lastDoneAt = now
        }
        save()
    }

    private func setStatus(_ hobbyId: String, _ status: LoopHobbyStatus) {
        guard let i = store.hobbies.firstIndex(where: { $0.id == hobbyId }) else { return }
        store.hobbies[i].status = status
        save()
    }

    private func mutate(_ id: String, _ change: (inout LoopPromise) -> Void) {
        guard let i = store.promises.firstIndex(where: { $0.id == id }) else { return }
        change(&store.promises[i])
        save()
    }

    private func load() {
        guard let data = try? Data(contentsOf: MycotoPaths.loop),
              let decoded = try? JSONDecoder().decode(LoopStore.self, from: data) else { return }
        store = decoded
    }

    private func save() {
        if let data = try? JSONEncoder().encode(store) {
            try? data.write(to: MycotoPaths.loop, options: .atomic)
        }
        NotificationCenter.default.post(name: Self.changed, object: nil)
    }
}
