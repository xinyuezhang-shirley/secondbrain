import Foundation

struct SkipNotice: Codable {
    var id: String
    var title: String
    var reason: String
    var unread: Bool
    var at: TimeInterval
    var restartHobbyId: String?
    var restartLine: String?
    var day: String?
}

/// She does not tell Shirley to work. She picks what can wait today, and why.
/// Candidates are today's Obsidian tasks (plus any legacy in-app tasks). Never calendar events,
/// never tasks planned for a later day.
/// Skipping is for today only. She never edits a note or deletes a task.
/// One decision per day: once Shirley answers (skip or keep), she stops suggesting until tomorrow.
final class SkipBoard {
    static let shared = SkipBoard()

    private(set) var notice: SkipNotice?
    private var spokeAt = Date.distantPast
    private var spokeDay = ""
    private var spokeCount = 0

    var hasUnread: Bool { notice?.unread == true }

    func candidates(now: Date) -> [TodayItem] {
        let day = LifeMemory.dayStamp(now)
        var seen = Set<String>()
        return (ObsidianTasks.shared.today(now: now) + TaskBook.shared.todayItems())
            .filter { seen.insert($0.title.lowercased()).inserted }
            .filter { MycotoMind.shared.answeredOn("skip:\($0.id)", day: day) == nil }
    }

    func decidedToday(_ now: Date = Date()) -> Bool {
        MycotoMind.shared.answeredAny(prefix: "skip:", day: LifeMemory.dayStamp(now)) != nil
    }

    func refresh(world: LifeWorld) {
        let day = LifeMemory.dayStamp(world.now)
        if decidedToday(world.now) {
            if notice?.day != day { notice = nil }
            notice?.unread = false
            return
        }
        let items = candidates(now: world.now)
        if let current = notice, current.day == day, items.contains(where: { $0.id == current.id }) {
            return
        }
        notice = nil
        let events = TodayBoard.shared.items(now: world.now).filter { $0.kind == "event" }.count
        let busy = events >= 2 || world.hour >= 21 || StuckSense.isStuck(world)
        // She learns: if Shirley keeps turning suggestions down, only speak up on heavy days.
        let picky = MycotoMind.shared.recentCount("skip_kept", days: 7) >= 3
            && MycotoMind.shared.recentCount("skip_taken", days: 7) == 0
        let needed = picky ? 5 : 2
        guard items.count >= needed || (!picky && items.count == 1 && busy) else { return }
        guard let pick = items.max(by: { score($0, world: world) < score($1, world: world) }) else { return }
        let hobby = HobbyBook.shared.stale()
        let key = "skip:\(pick.id)"
        let alreadySaid = MycotoMind.shared.asked(key, within: 14 * 3600)
        notice = SkipNotice(
            id: pick.id,
            title: pick.title,
            reason: reason(for: pick, others: items.count - 1, world: world),
            unread: !alreadySaid,
            at: Date().timeIntervalSince1970,
            restartHobbyId: hobby?.id,
            restartLine: hobby.map { "\($0.name): \($0.restart)" },
            day: day
        )
        if !alreadySaid {
            MycotoMind.shared.noteAsked(key, "skip \(pick.title) today?")
        }
    }

    /// Speak up on her own at most twice a day, two hours apart, never during focus.
    func shouldSpeakUp(world: LifeWorld) -> Bool {
        guard hasUnread, !world.focusActive, world.hour >= 8, world.hour < 23 else { return false }
        let day = LifeMemory.dayStamp(world.now)
        if spokeDay != day { spokeDay = day; spokeCount = 0 }
        return spokeCount < 2 && Date().timeIntervalSince(spokeAt) > 2 * 3600
    }

    func noteSpoke() {
        spokeAt = Date()
        spokeCount += 1
    }

    /// "skip it": today only. Nothing is deleted.
    func accept() {
        guard let notice else { return }
        MycotoMind.shared.noteAnswer("skip:\(notice.id)", "skip it")
        MycotoMind.shared.note("skip_taken", notice.title)
        self.notice?.unread = false
    }

    /// "I'll keep it": she learns this one matters and picks something else later.
    func keep() {
        guard let notice else { return }
        MycotoMind.shared.noteAnswer("skip:\(notice.id)", "kept it")
        MycotoMind.shared.note("skip_kept", notice.title)
        self.notice = nil
    }

    func markRead() {
        notice?.unread = false
    }

    func talkLine() -> String? {
        guard let notice, notice.unread else { return nil }
        if let restart = notice.restartLine {
            return "I'd skip \(notice.title) today. \(notice.reason) maybe \(restart) instead."
        }
        return "I'd skip \(notice.title) today. \(notice.reason)"
    }

    func body() -> String {
        let list = candidates(now: Date())
        guard let notice else {
            var text: String
            if decidedToday() {
                text = "You already decided today. Everything else stays. I'll look again tomorrow."
            } else if list.isEmpty {
                text = "No open tasks in Obsidian right now, so there's nothing to skip. Add one on the desk (Today) and it goes in Task Inbox."
            } else {
                text = "Nothing I'd skip right now. The list looks doable."
            }
            let restarts = HobbyBook.shared.staleList().prefix(3).map { "• \($0.name): \($0.restart)" }
            if !restarts.isEmpty {
                text += "\n\nTiny ways back into a hobby:\n" + restarts.joined(separator: "\n")
            }
            return text
        }
        var text = "Skip today: \(notice.title)\n\n\(notice.reason)"
        if let restart = notice.restartLine {
            text += "\n\nWith the gap: \(restart)"
        }
        let rest = list.filter { $0.id != notice.id }.prefix(6).map { "• \($0.title)" }
        if !rest.isEmpty {
            text += "\n\nStill on the list:\n" + rest.joined(separator: "\n")
        }
        text += "\n\nSkipping is for today. She never edits your notes."
        return text
    }

    private func score(_ item: TodayItem, world: LifeWorld) -> Double {
        let t = item.title.lowercased()
        var s = 0.0
        let heavy = ["paper", "read", "interview", "leetcode", "write", "review", "prep", "understand",
                     "essay", "study", "apply", "application", "draft", "research", "report", "clean"]
        let quick = ["call", "pay", "buy", "email", "text", "reply", "cancel", "pick up", "return", "submit"]
        let context = t + " " + (item.note ?? "").lowercased()
        if heavy.contains(where: { context.contains($0) }) { s += 1.2 }
        switch item.priority {
        case 2: s -= 1.5
        case 1: s -= 0.5
        case -1: s += 1.0
        default: break
        }
        if quick.contains(where: { t.contains($0) }) { s -= 0.6 }
        s += MycotoMind.shared.skipLean(item.title) * 0.6
        if MycotoMind.shared.keptBefore(item.title) { s -= 3 }
        let cal = Calendar.current
        let endOfToday = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: world.now)) ?? world.now
        if let due = item.due {
            if due < cal.startOfDay(for: world.now) { s -= 0.3 }
            else if due < endOfToday { s -= 1.5 }
            else { s += 1.5 }
        } else if item.planned == nil {
            s += 0.5
        }
        return s
    }

    private func reason(for item: TodayItem, others: Int, world: LifeWorld) -> String {
        let t = item.title.lowercased()
        if item.due == nil, item.planned == nil {
            return "it has no day on it. it was never really today's."
        }
        if item.priority == -1 {
            return "you marked it low priority yourself. I'm just agreeing with you."
        }
        if MycotoMind.shared.skipLean(item.title) > 0 {
            return "you've let things like this wait before and nothing caught fire."
        }
        if let kept = KeepBook.shared.latest,
           ["paper", "read", "write", "review", "study", "understand", "research"].contains(where: { t.contains($0) }) {
            return "it's a \"\(kept.phrase)\" kind of task, and you've got \(others) other thing\(others == 1 ? "" : "s") going."
        }
        if world.hour >= 21 {
            return "it's late. tomorrow-you is better at this than tonight-you."
        }
        if StuckSense.isStuck(world) {
            return "you're already circling. adding this one won't make starting easier."
        }
        if others >= 3 {
            return "\(others + 1) things is too many for one day. this one loses the least by waiting."
        }
        return "of everything on the list, this one loses the least by waiting."
    }
}
