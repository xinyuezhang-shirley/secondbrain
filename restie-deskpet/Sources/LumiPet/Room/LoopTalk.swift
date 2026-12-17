import AppKit

/// What her "!" is about. One at a time, highest first.
enum LoopSignal: Equatable {
    case checkIn(String)   // 1. check-ins on promises
    case overload          // 2. today looks overloaded
    case plan(String)      // 3. next-step planning
    case stuck             // low priority: a guess about being stuck
    case story             // her own stories, every few days at most
}

/// A running "work with me" session.
struct WorkSession {
    var promiseId: String?
    var minutes: Int
    var endsAt: Date
    var pausedLeft: TimeInterval?

    var remaining: TimeInterval { pausedLeft ?? max(0, endsAt.timeIntervalSinceNow) }
    var clock: String {
        let left = Int(ceil(remaining))
        return String(format: "%02d:%02d", left / 60, left % 60)
    }
}

/// Room-side Restie loop: the "!" queue, check-ins, the talk menu, work-with-me, sticky notes, reminders.
/// Every question offers chips; typing only happens in chat.
final class LoopTalk {
    static let shared = LoopTalk()

    // Wiring (set by Companion)
    var world: () -> LifeWorld = { LifeWorld() }
    var openChat: (ChatLane) -> Void = { _ in }
    var startNewHobby: () -> Void = {}
    var planNextStep: (String) -> Void = { _ in }
    var askTime: (String) -> Void = { _ in }
    var askOwnStep: (String) -> Void = { _ in }
    var openCorkboard: () -> Void = {}
    var openKeepsakes: (_ filter: String, _ addForHobby: String?) -> Void = { _, _ in }
    var celebrate: (_ big: Bool) -> Void = { _ in }
    var sitAtDesk: () -> Void = {}
    var showMailbox: () -> Void = {}

    private(set) var session: WorkSession?
    private var timer: Timer?

    private init() {}

    // MARK: - The "!"

    func currentSignal() -> LoopSignal? {
        let w = world()
        let loop = HobbyLoop.shared
        if let p = loop.checkInDue(now: w.now) { return .checkIn(p.id) }
        if !loop.thisWeek.isEmpty || !loop.hobbies.isEmpty {
            SkipBoard.shared.refresh(world: w)
            if SkipBoard.shared.hasUnread, !SkipBoard.shared.decidedToday(w.now) { return .overload }
        }
        if let h = loop.needsPlan(now: w.now) { return .plan(h.id) }
        if StuckSense.isStuck(w),
           !MycotoMind.shared.asked("signal:stuck", within: 20 * 3600),
           AssumptionDraft.untried(kind: StuckSense.kind(w), world: w) != nil {
            return .stuck
        }
        if storyLine() != nil, !MycotoMind.shared.asked("signal:story", within: 3 * 86400) { return .story }
        return nil
    }

    private(set) var signal: LoopSignal?

    /// Recomputed every few seconds (it reads Obsidian and the calendar), not every frame.
    func refreshSignal() {
        signal = session == nil ? currentSignal() : nil
    }

    var hasSignal: Bool { session == nil && signal != nil }

    /// Tapping her: "!" goes straight to the question. Otherwise a small Talk / Work with me menu.
    func tapMycoto() {
        if session != nil { sessionMenu(); return }
        if let signal = currentSignal() {
            present(signal)
            refreshSignal()
            return
        }
        TalkEngine.shared.prompt(pick(["hi.", "oh. hi.", "you rang?", "hello hello."]), [
            ("talk", "talk"),
            ("work", "work with me"),
            ("never", "never mind")
        ]) { [weak self] id in
            switch id {
            case "talk": self?.openChat(.obstacles)
            case "work": self?.startWork()
            default: break
            }
        }
    }

    func present(_ signal: LoopSignal) {
        switch signal {
        case .checkIn(let id): checkIn(id)
        case .overload: overload()
        case .plan(let id): offerPlan(id)
        case .stuck:
            MycotoMind.shared.noteAsked("signal:stuck", "stuck guess")
            let w = world()
            TalkEngine.shared.startAssumption(world: w, kind: StuckSense.kind(w), correction: nil)
        case .story: story()
        }
    }

    // MARK: - Check-in ladder

    /// After the planned time. Each round offers a different kind of help.
    func checkIn(_ promiseId: String) {
        guard let p = HobbyLoop.shared.promise(promiseId) else { return }
        HobbyLoop.shared.markAsked(promiseId)
        var question = p.notYet == 0 ? "did you \(lowerFirst(p.step))?" : "how did \(lowerFirst(p.step)) go this time?"
        if HobbyLoop.isMissed(p.date) { question += " (it was for \(HobbyLoop.dayName(p.date)).)" }
        TalkEngine.shared.prompt(question, [
            ("did", "did it"),
            ("not", "not yet")
        ]) { [weak self] id in
            if id == "did" { self?.didIt(promiseId) } else { self?.notYet(promiseId) }
        }
    }

    /// Tapping a sticky note: its goal, and Did it / Not yet / Let it go.
    func tapNote(_ promiseId: String) {
        guard let p = HobbyLoop.shared.promise(promiseId) else { return }
        let hobby = HobbyLoop.shared.hobby(p.hobbyId)
        var text = "\(p.step) · \(HobbyLoop.whenLabel(p.date))."
        if let goal = hobby?.goal { text += " goal: \(goal)." }
        else if hobby?.kind == .keep { text += " keeping \(hobby?.name ?? "it") in your life." }
        TalkEngine.shared.prompt(text, [
            ("did", "did it"),
            ("not", "not yet"),
            ("move", "reschedule"),
            ("go", "let it go")
        ]) { [weak self] id in
            switch id {
            case "did": self?.didIt(promiseId)
            case "not": self?.notYet(promiseId)
            case "move": self?.pickTime(promiseId)
            default: self?.letGoChoice(promiseId)
            }
        }
    }

    func didIt(_ promiseId: String) {
        guard let p = HobbyLoop.shared.promise(promiseId) else { return }
        HobbyLoop.shared.didIt(promiseId)
        celebrate(false)
        let hobby = HobbyLoop.shared.hobby(p.hobbyId)
        var chips: [(id: String, label: String)] = [("keep", "save a keepsake")]
        if let cp = hobby?.nextCheckpoint, hobby?.kind == .goal {
            chips.append(("cp", "that finished \"\(short(cp.title, 18))\""))
        }
        chips.append(("done", "done"))
        TalkEngine.shared.prompt(pick(["you did it. look at you.", "yes. that counts.", "nice. I knew it."]), chips) { [weak self] id in
            switch id {
            case "keep": self?.openKeepsakes("me", p.hobbyId)
            case "cp": self?.reachCheckpoint(p.hobbyId)
            default: TalkEngine.shared.say("it's off the board. on to the next.")
            }
        }
    }

    func reachCheckpoint(_ hobbyId: String) {
        guard let reached = HobbyLoop.shared.reachCheckpoint(hobbyId) else { return }
        celebrate(true)
        let hobby = HobbyLoop.shared.hobby(hobbyId)
        let next = hobby?.nextCheckpoint
        let line = next == nil
            ? "\"\(reached.title)\". that was the last checkpoint. the whole goal. I'm a little emotional."
            : "a whole checkpoint: \"\(reached.title)\". next milestone is \"\(next!.title)\"."
        var chips: [(id: String, label: String)] = [("keep", "save a keepsake")]
        if next != nil { chips.append(("plan", "first step toward it")) }
        chips.append(("later", "later"))
        TalkEngine.shared.prompt(line, chips) { [weak self] id in
            switch id {
            case "keep": self?.openKeepsakes("me", hobbyId)
            case "plan": self?.planNextStep(hobbyId)
            default: TalkEngine.shared.say("I'll ask about the next step another day.")
            }
        }
    }

    func notYet(_ promiseId: String) {
        let count = HobbyLoop.shared.notYet(promiseId)
        guard let p = HobbyLoop.shared.promise(promiseId) else { return }
        switch count {
        case 1:
            TalkEngine.shared.prompt("no worries. try again tomorrow?", [
                ("tomorrow", "tomorrow"),
                ("time", "pick a new time"),
                ("smaller", "make it smaller")
            ]) { [weak self] id in
                switch id {
                case "tomorrow":
                    HobbyLoop.shared.move(promiseId, to: HobbyLoop.date(for: "tomorrow"))
                    TalkEngine.shared.say("tomorrow, then. same step.")
                case "time": self?.pickTime(promiseId)
                default: self?.makeSmaller(promiseId)
                }
            }
        case 2:
            TalkEngine.shared.prompt("maybe the step is too big. what about just 5 minutes? or a different day.", [
                ("smaller", "make it smaller"),
                ("now", "work on it now"),
                ("move", "another day")
            ]) { [weak self] id in
                switch id {
                case "now": self?.chooseLength(promiseId)
                case "move": self?.pickTime(promiseId)
                default: self?.makeSmaller(promiseId)
                }
            }
        default:
            TalkEngine.shared.prompt("seems like now isn't the right time for \(lowerFirst(p.step)), and that's okay.", [
                ("keep", "keep trying"),
                ("later", "save for later"),
                ("go", "let it go")
            ]) { [weak self] id in
                switch id {
                case "keep":
                    self?.pickTime(promiseId, freshStart: true)
                case "later":
                    let name = HobbyLoop.shared.hobby(p.hobbyId)?.name ?? "it"
                    HobbyLoop.shared.saveForLater(promiseId: promiseId)
                    Mailbox.shared.system("\(name) moved to Someday on the corkboard.")
                    TalkEngine.shared.say("\(name) is on the someday shelf. whenever you want it.")
                default:
                    self?.letGoHobby(promiseId)
                }
            }
        }
    }

    /// Reschedule. `freshStart` (after a third "not yet" → keep trying) also resets the ladder.
    func pickTime(_ promiseId: String, freshStart: Bool = false) {
        guard let p = HobbyLoop.shared.promise(promiseId) else { return }
        var chips: [(id: String, label: String)] = []
        if let free = HobbyChat.freeSlot(), let t = Double(free.id.dropFirst(5)) {
            // Short label so the room's chips fit: "8:30pm free" / "tmrw 8pm free".
            let when = Date(timeIntervalSince1970: t)
            let f = DateFormatter()
            f.dateFormat = Calendar.current.component(.minute, from: when) == 0 ? "ha" : "h:mma"
            let time = f.string(from: when).lowercased()
            chips.append((free.id, Calendar.current.isDateInToday(when) ? "\(time) free" : "tmrw \(time) free"))
        } else if HobbyLoop.date(for: "tonight") > Date() {
            chips.append(("tonight", "tonight"))
        }
        chips += [("tomorrow", "tomorrow"), ("weekend", "weekend"), ("day", "other day…")]
        let ask = HobbyLoop.isMissed(p.date) ? "it was for \(HobbyLoop.dayName(p.date)). when instead?" : "when works?"
        TalkEngine.shared.prompt(ask, chips) { [weak self] id in
            if id == "day" { self?.pickDay(promiseId, freshStart: freshStart); return }
            let date: Date
            if id.hasPrefix("free:") { date = Date(timeIntervalSince1970: Double(id.dropFirst(5)) ?? 0) }
            else if id == "tonight" { date = HobbyLoop.date(for: "tonight") }
            else { date = HobbyLoop.onDay(HobbyLoop.date(for: id), keepingTimeOf: p.date) }
            self?.reschedule(promiseId, to: date, freshStart: freshStart)
        }
    }

    /// The next six days by name, plus typing a time.
    private func pickDay(_ promiseId: String, freshStart: Bool) {
        guard let p = HobbyLoop.shared.promise(promiseId) else { return }
        let cal = Calendar.current
        let f = DateFormatter()
        f.dateFormat = "EEE d"
        var chips: [(id: String, label: String)] = (2...5).compactMap { offset in
            guard let day = cal.date(byAdding: .day, value: offset, to: Date()) else { return nil }
            return ("d:\(day.timeIntervalSince1970)", f.string(from: day).lowercased())
        }
        chips.append(("type", "type a time"))
        TalkEngine.shared.prompt("which day?", chips) { [weak self] id in
            if id == "type" { self?.askTime(promiseId); return }
            guard let t = Double(id.dropFirst(2)) else { return }
            let date = HobbyLoop.onDay(Date(timeIntervalSince1970: t), keepingTimeOf: p.date)
            self?.reschedule(promiseId, to: date, freshStart: freshStart)
        }
    }

    private func reschedule(_ promiseId: String, to date: Date, freshStart: Bool) {
        if freshStart {
            HobbyLoop.shared.keepTrying(promiseId, until: date)
        } else {
            HobbyLoop.shared.move(promiseId, to: date)
        }
        TalkEngine.shared.say("moved to \(HobbyLoop.whenLabel(date)). the note on the wall and in Obsidian moved too.")
    }

    func makeSmaller(_ promiseId: String) {
        guard let p = HobbyLoop.shared.promise(promiseId) else { return }
        let five = "5 minutes of \(lowerFirst(stripMinutes(p.step)))"
        let look = Self.tinier(p.step, hobby: HobbyLoop.shared.hobby(p.hobbyId)?.name ?? "")
        TalkEngine.shared.prompt("smaller how?", [
            ("five", short(five, 26)),
            ("look", short(look, 26)),
            ("own", "write my own")
        ]) { [weak self] id in
            switch id {
            case "own": self?.askOwnStep(promiseId)
            default:
                let step = id == "five" ? five : look
                HobbyLoop.shared.shrink(promiseId, to: step)
                MycotoMind.shared.note("next_told", p.hobbyId)
                var next: [(id: String, label: String)] = [("now", "work on it now")]
                if p.date > Date() {
                    next.append(("keep", "\(HobbyLoop.whenLabel(p.date)) is fine"))
                }
                next.append(("move", "another time"))
                TalkEngine.shared.prompt("okay: \(step). want to do it with me now?", next) { [weak self] pick in
                    switch pick {
                    case "now": self?.startSession(promiseId: promiseId, minutes: step.hasPrefix("5 minutes") ? 5 : 10)
                    case "move": self?.pickTime(promiseId)
                    default: TalkEngine.shared.say("the note's updated.")
                    }
                }
            }
        }
    }

    private func letGoChoice(_ promiseId: String) {
        guard let p = HobbyLoop.shared.promise(promiseId) else { return }
        let name = HobbyLoop.shared.hobby(p.hobbyId)?.name ?? "the hobby"
        TalkEngine.shared.prompt("just this step, or \(name) for now?", [
            ("step", "just this step"),
            ("hobby", "all of \(short(name, 14))"),
            ("never", "never mind")
        ]) { [weak self] id in
            switch id {
            case "step":
                HobbyLoop.shared.dropPromise(promiseId)
                TalkEngine.shared.say("step's off the board. \(name) stays.")
            case "hobby": self?.letGoHobby(promiseId)
            default: break
            }
        }
    }

    private func letGoHobby(_ promiseId: String) {
        guard let p = HobbyLoop.shared.promise(promiseId) else { return }
        let name = HobbyLoop.shared.hobby(p.hobbyId)?.name ?? "it"
        HobbyLoop.shared.letGo(promiseId: promiseId)
        TalkEngine.shared.say("letting \(name) go. it'll be here if you want it back.")
    }

    // MARK: - Overload, planning, stories

    private func overload() {
        guard let notice = SkipBoard.shared.notice else { return }
        let load = SkipBoard.shared.candidates(now: Date()).count
        var line = "today's full: \(load) things. I'd let \(notice.title) wait"
        if let promise = HobbyLoop.shared.thisWeek.first(where: { Calendar.current.isDateInToday($0.date) }) {
            line += " so \"\(lowerFirst(promise.step))\" still fits."
        } else {
            line += ". \(notice.reason)"
        }
        SkipBoard.shared.markRead()
        TalkEngine.shared.prompt(line, [
            ("skip", "let it wait"),
            ("keep", "I'll keep it")
        ], style: .skip) { id in
            if id == "skip" {
                SkipBoard.shared.accept()
                TalkEngine.shared.say("done. \(notice.title) is tomorrow's problem.")
            } else {
                SkipBoard.shared.keep()
                TalkEngine.shared.say("okay, it all stays. I'll stay out of your list today.")
            }
        }
    }

    private func offerPlan(_ hobbyId: String) {
        guard let hobby = HobbyLoop.shared.hobby(hobbyId) else { return }
        HobbyLoop.shared.markPlanAsked(hobbyId)
        let line: String
        if let cp = hobby.nextCheckpoint, hobby.kind == .goal {
            line = "\(hobby.name) has no step this week. next milestone: \"\(cp.title)\". want a tiny one?"
        } else {
            line = "nothing on the board for \(hobby.name) this week. want a tiny step?"
        }
        TalkEngine.shared.prompt(line, [
            ("plan", "plan a step"),
            ("not", "not this week")
        ]) { [weak self] id in
            if id == "plan" { self?.planNextStep(hobbyId) }
            else { TalkEngine.shared.say("okay. it'll keep.") }
        }
    }

    private func storyLine() -> String? {
        if let thing = KeepsakeBook.shared.recent.first,
           Date().timeIntervalSince1970 - thing.at < 3 * 86400 {
            return "I brought back \(thing.title) today. \(thing.spoken)"
        }
        if let mine = MycotoMind.shared.projects.max(by: { ($0.lastAt ?? 0) < ($1.lastAt ?? 0) }), let piece = mine.lastPiece {
            return "I did \(piece). it's \(MycotoMind.stage(mine))."
        }
        return nil
    }

    private func story() {
        guard let line = storyLine() else { return }
        MycotoMind.shared.noteAsked("signal:story", line)
        TalkEngine.shared.prompt(line, [
            ("show", "show me"),
            ("nice", "nice")
        ]) { [weak self] id in
            if id == "show" { self?.openKeepsakes("mycoto", nil) }
            else { TalkEngine.shared.say("thank you. I'm proud of it.") }
        }
    }

    // MARK: - Work with me

    /// Clock, or Mycoto → work with me. Same mode either way.
    func startWork() {
        if session != nil { sessionMenu(); return }
        let notes = HobbyLoop.shared.thisWeek
        var chips: [(id: String, label: String)] = notes.map { ($0.id, short(lowerFirst($0.step), 20)) }
        chips.append(("hang", "just hang out"))
        TalkEngine.shared.prompt("what are we doing?", chips) { [weak self] id in
            self?.chooseLength(id == "hang" ? nil : id)
        }
    }

    func chooseLength(_ promiseId: String?) {
        TalkEngine.shared.prompt("how long?", [
            ("10", "10 min"),
            ("25", "25 min"),
            ("45", "45 min"),
            ("60", "60 min")
        ]) { [weak self] id in
            self?.startSession(promiseId: promiseId, minutes: Int(id) ?? 25)
        }
    }

    func startSession(promiseId: String?, minutes: Int) {
        session = WorkSession(promiseId: promiseId, minutes: minutes, endsAt: Date().addingTimeInterval(TimeInterval(minutes * 60)))
        sitAtDesk()
        TalkEngine.shared.say("okay. \(minutes) minutes. I'll work on mine too.")
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.tickSession() }
        RunLoop.main.add(timer!, forMode: .common)
    }

    private func sessionMenu() {
        guard let s = session else { return }
        let paused = s.pausedLeft != nil
        TalkEngine.shared.prompt("\(s.clock) left. I'm drawing.", [
            ("pause", paused ? "resume" : "pause"),
            ("end", "end early"),
            ("keep", "keep going")
        ]) { [weak self] id in
            guard let self, var s = self.session else { return }
            switch id {
            case "pause":
                if let left = s.pausedLeft {
                    s.endsAt = Date().addingTimeInterval(left)
                    s.pausedLeft = nil
                } else {
                    s.pausedLeft = s.remaining
                }
                self.session = s
            case "end": self.endSession()
            default: break
            }
        }
    }

    private func tickSession() {
        guard let s = session, s.pausedLeft == nil, s.remaining <= 0 else { return }
        endSession()
    }

    private func endSession() {
        guard let s = session else { return }
        timer?.invalidate()
        timer = nil
        session = nil
        NSSound(named: NSSound.Name("Purr"))?.play()
        let done = max(1, s.minutes - Int(s.remaining / 60))
        guard let promiseId = s.promiseId, let p = HobbyLoop.shared.promise(promiseId) else {
            TalkEngine.shared.say("time. that was nice. same time tomorrow?")
            return
        }
        HobbyLoop.shared.logSession(hobbyId: p.hobbyId, minutes: done)
        TalkEngine.shared.prompt("*stretches* time. how did \(lowerFirst(p.step)) go?", [
            ("did", "did it"),
            ("progress", "made progress"),
            ("not", "didn't get to it")
        ]) { [weak self] id in
            switch id {
            case "did": self?.didIt(promiseId)
            case "progress":
                HobbyLoop.shared.madeProgress(promiseId)
                TalkEngine.shared.say("progress counts. the note stays up.")
            default: self?.notYet(promiseId)
            }
        }
    }

    var sessionRunning: Bool { session != nil }

    // MARK: - Reminders

    /// At a promise's planned time: a reminder in the mailbox (and a quiet banner).
    func checkReminders() {
        guard let p = HobbyLoop.shared.reminderDue() else { return }
        HobbyLoop.shared.markReminded(p.id)
        Mailbox.shared.remind(p, hobby: HobbyLoop.shared.hobby(p.hobbyId))
    }

    /// Mailbox → the reminders list, plus a shortcut to work on the latest one.
    func tapMailbox() {
        let latest = Mailbox.shared.items.first { $0.unread && $0.kind == "reminder" }
        showMailbox()
        Mailbox.shared.markAllRead()
        guard let latest, let id = latest.promiseId, HobbyLoop.shared.promise(id)?.state == .open else { return }
        TalkEngine.shared.prompt(latest.text, [
            ("now", "work with me"),
            ("later", "later")
        ]) { [weak self] pick in
            if pick == "now" { self?.chooseLength(id) }
        }
    }

    // MARK: - Words

    static func tinier(_ step: String, hobby: String) -> String {
        let h = (hobby + " " + step).lowercased()
        if h.contains("draw") || h.contains("sketch") || h.contains("paint") { return "draw one circle, any paper" }
        if h.contains("poem") || h.contains("writ") || h.contains("story") { return "write one bad line" }
        if h.contains("guitar") || h.contains("piano") || h.contains("music") || h.contains("chord") { return "play one chord, once" }
        if h.contains("read") || h.contains("book") { return "read one page" }
        if h.contains("film") || h.contains("movie") { return "watch the first 5 minutes" }
        if h.contains("travel") || h.contains("trip") { return "look up one place" }
        return "just open it and look"
    }

    private func stripMinutes(_ step: String) -> String {
        step.replacingOccurrences(of: #"^\d+ minutes of "#, with: "", options: .regularExpression)
    }

    private func lowerFirst(_ s: String) -> String {
        guard let first = s.first else { return s }
        if s.count > 1, s[s.index(after: s.startIndex)].isUppercase { return s }
        return first.lowercased() + s.dropFirst()
    }

    private func short(_ s: String, _ n: Int) -> String {
        s.count > n ? String(s.prefix(n - 1)) + "…" : s
    }

    private var pickSalt = 0
    private func pick(_ lines: [String]) -> String {
        pickSalt += 1
        return lines[pickSalt % lines.count]
    }
}
