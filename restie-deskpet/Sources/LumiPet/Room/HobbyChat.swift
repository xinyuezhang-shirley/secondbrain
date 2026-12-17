import Foundation

/// What the scripted chat needs from the chat window.
protocol ChatSurface: AnyObject {
    func mycotoSays(_ text: String)
    func offerChips(_ chips: [(id: String, label: String)])
    func clearChips()
    func setTypingHint(_ text: String)
}

/// Chip-first conversations: onboarding / + New hobby, planning a next step, a new time, your own smaller step.
/// Every question offers chips; typing is only needed for the goal and a custom step or time.
/// Any step can be skipped.
final class HobbyChat {
    weak var surface: ChatSurface?
    var whisper: ((String, @escaping (Result<String, Error>) -> Void) -> Void)?
    var askCalendar: (() -> Void)?
    var onCommitted: (() -> Void)?
    var onFinished: (() -> Void)?

    private enum Step: Equatable {
        case none, tour, missing, missingTyped, kind, goal, checkpoints, checkpointsTyped, why, step, stepTyped, when, whenTyped, calendar, promise
        case planStep, planStepTyped, planWhen, planWhenTyped, planPromise
        case timeTyped(String), ownStepTyped(String)
        case track
    }

    private var step: Step = .none
    private var name = ""
    private var kind: LoopHobbyKind = .keep
    private var goal: String?
    private var why: String?
    private var checkpoints: [String] = []
    private var tiny = ""
    private var when: Date?
    private var hobbyId: String?
    private var suggestions: [String] = []
    private var isOnboarding = false
    private var planMode = false
    private var waiting = false

    var isActive: Bool {
        if case .none = step { return false }
        return true
    }

    // MARK: - Entry points

    func beginOnboarding() {
        reset()
        isOnboarding = !HobbyLoop.shared.onboarded
        if isOnboarding {
            step = .tour
            say("hi. I'm Mycoto. quick tour of my room: the desk is my corkboard, your promises go there. the shelf holds keepsakes. the clock is for working together. the mailbox gets reminders. when I have a \"!\", tap me.")
            chips([("ok", "okay"), ("skip", "skip the tour")])
        } else {
            askMissing()
        }
    }

    func beginPlan(_ hobbyId: String) {
        reset()
        guard let hobby = HobbyLoop.shared.hobby(hobbyId) else { return }
        self.hobbyId = hobbyId
        name = hobby.name
        planMode = true
        guard HobbyLoop.shared.canPromise else {
            say("you already have three promises on the board. finish or move one and we'll add this.")
            finish()
            return
        }
        step = .planStep
        let toward = hobby.kind == .goal ? hobby.nextCheckpoint.map { " toward \"\($0.title)\"" } ?? "" : ""
        say("next tiny step for \(name)\(toward)? pick one or write your own.")
        offerSteps(name: name, checkpoint: hobby.nextCheckpoint?.title)
    }

    func beginTime(_ promiseId: String) {
        reset()
        step = .timeTyped(promiseId)
        say("type a time, like \"thu 7pm\" or \"tomorrow 8\".")
        surface?.setTypingHint("thu 7pm…")
        chips([("cancel", "never mind")])
    }

    func beginOwnStep(_ promiseId: String) {
        reset()
        step = .ownStepTyped(promiseId)
        say("what's the smaller version? type it.")
        surface?.setTypingHint("the smaller step…")
        chips([("cancel", "never mind")])
    }

    /// "Track a hobby or task" lane.
    func beginTrack() {
        reset()
        step = .track
        var c: [(id: String, label: String)] = [("new", "+ new hobby")]
        if HobbyLoop.shared.canPromise, !HobbyLoop.shared.hobbies.isEmpty { c.append(("step", "a tiny step for a hobby")) }
        if !HobbyLoop.shared.thisWeek.isEmpty { c.append(("move", "move a promise")) }
        c.append(("type", "something else"))
        say("what are we tracking?")
        chips(c)
    }

    // MARK: - Input

    func pick(_ id: String) {
        if waiting { return }
        surface?.clearChips()
        switch step {
        case .tour:
            askMissing()
        case .missing:
            if id == "else" {
                step = .missingTyped
                say("what is it? just the name.")
                surface?.setTypingHint("e.g. guitar")
                chips([("skip", "skip")])
            } else if id == "skip" {
                finish(skipped: true)
            } else {
                chooseHobby(id)
            }
        case .missingTyped:
            finish(skipped: true)
        case .kind:
            if id == "goal" {
                kind = .goal
                step = .goal
                say("what's the goal, in your own words?")
                surface?.setTypingHint("play the song from my favorite movie")
                chips([("skip", "skip")])
            } else {
                kind = .keep
                askWhy()
            }
        case .goal:
            askWhy()
        case .checkpoints:
            switch id {
            case "ok": askWhy(afterCheckpoints: true)
            case "edit":
                step = .checkpointsTyped
                say("type them separated by ; and I'll use yours.")
                surface?.setTypingHint("learn 4 chords; play the intro; …")
                chips([("skip", "keep mine")])
            default:
                checkpoints = []
                askWhy(afterCheckpoints: true)
            }
        case .checkpointsTyped:
            askWhy(afterCheckpoints: true)
        case .why:
            askStep()
        case .step, .planStep:
            if id == "own" {
                step = step == .step ? .stepTyped : .planStepTyped
                say("type your tiny step.")
                surface?.setTypingHint("find the chords")
                chips([("cancel", "never mind")])
            } else if let i = Int(id), i < suggestions.count {
                tiny = suggestions[i]
                askWhen()
            } else if id == "skip" {
                finish(skipped: true)
            }
        case .stepTyped, .planStepTyped:
            finish(skipped: true)
        case .when, .planWhen:
            if id == "pick" {
                step = step == .when ? .whenTyped : .planWhenTyped
                say("type a time, like \"thu 7pm\".")
                surface?.setTypingHint("thu 7pm…")
                chips([("tomorrow", "just tomorrow")])
            } else if id.hasPrefix("free:"), let t = Double(id.dropFirst(5)) {
                when = Date(timeIntervalSince1970: t)
                afterWhen()
            } else {
                when = HobbyLoop.date(for: id)
                afterWhen()
            }
        case .whenTyped, .planWhenTyped:
            when = HobbyLoop.date(for: "tomorrow")
            afterWhen()
        case .calendar:
            UserDefaults.standard.set(true, forKey: "mycoto.calendarAsked")
            if id == "sure" { askCalendar?() }
            askPromise()
        case .promise, .planPromise:
            if id == "promise" { commit() } else {
                say("okay. it's written down but not promised. tap + on the corkboard when you're ready.")
                saveHobbyOnly()
                finish()
            }
        case .timeTyped, .ownStepTyped:
            finish()
        case .track:
            switch id {
            case "new": beginOnboarding()
            case "step":
                let pool = HobbyLoop.shared.hobbies.filter { HobbyLoop.shared.openPromise(for: $0.id) == nil }
                if let first = (pool.isEmpty ? HobbyLoop.shared.hobbies : pool).first, pool.count <= 1 {
                    beginPlan(first.id)
                } else {
                    step = .track
                    say("which one?")
                    chips(pool.prefix(5).map { ("hobby:\($0.id)", $0.name) })
                }
            case "move":
                let notes = HobbyLoop.shared.thisWeek
                say("which promise?")
                chips(notes.map { ("moveid:\($0.id)", String($0.step.prefix(22))) })
            case "type":
                say("tell me. I'll keep it (tasks go in your Obsidian Task Inbox).")
                surface?.setTypingHint("type here…")
                step = .none
            default:
                if id.hasPrefix("hobby:") { beginPlan(String(id.dropFirst(6))) }
                else if id.hasPrefix("moveid:") { beginTime(String(id.dropFirst(7))) }
            }
        case .none:
            break
        }
    }

    /// Typed text. Returns false when the scripted chat is not waiting for it (free chat takes it).
    func receive(_ text: String) -> Bool {
        let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty, !waiting else { return isActive }
        surface?.clearChips()
        switch step {
        case .missing, .missingTyped:
            chooseHobby(value)
        case .goal:
            goal = value
            suggestCheckpoints()
        case .checkpointsTyped:
            checkpoints = value.split(whereSeparator: { $0 == ";" || $0 == "\n" })
                .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }.prefix(5).map { String($0) }
            askWhy(afterCheckpoints: true)
        case .why:
            why = value
            say("I'll remember that for the days it's hard.")
            askStep()
        case .step, .stepTyped, .planStep, .planStepTyped:
            tiny = value
            askWhen()
        case .when, .whenTyped, .planWhen, .planWhenTyped:
            guard let date = HobbyLoop.parseTime(value) else {
                say("I couldn't read that time. try \"thu 7pm\".")
                return true
            }
            when = date
            afterWhen()
        case .timeTyped(let id):
            guard let date = HobbyLoop.parseTime(value) else {
                say("I couldn't read that time. try \"thu 7pm\".")
                return true
            }
            HobbyLoop.shared.move(id, to: date)
            say("moved to \(HobbyLoop.whenLabel(date)).")
            finish()
        case .ownStepTyped(let id):
            HobbyLoop.shared.shrink(id, to: value)
            say("okay: \(value). the note's updated.")
            finish()
        default:
            return false
        }
        return true
    }

    // MARK: - Steps

    private func askMissing() {
        step = .missing
        say("what have you been missing?")
        let current = Set(HobbyLoop.shared.hobbies.map { $0.name.lowercased() })
        var options = HobbyBook.shared.hobbies.map(\.name)
        for extra in ["drawing", "reading", "writing", "music", "photography"] where !options.contains(where: { $0.lowercased() == extra }) {
            options.append(extra)
        }
        let pool = options.filter { !current.contains($0.lowercased()) }.prefix(6)
        var c: [(id: String, label: String)] = pool.map { ($0, $0) }
        c.append(("else", "something else"))
        c.append(("skip", "skip for now"))
        chips(c)
        surface?.setTypingHint("or type a hobby…")
    }

    private func chooseHobby(_ value: String) {
        name = value
        step = .kind
        say("are you working toward something with \(name), or do you just want to keep it in your life?")
        chips([("goal", "working toward something"), ("keep", "keep it in my life")])
    }

    private func suggestCheckpoints() {
        step = .checkpoints
        let fallback = Self.defaultCheckpoints(name: name, goal: goal ?? "")
        thinking()
        let prompt = """
        Shirley's hobby: \(name). Her goal in her words: "\(goal ?? "")".
        Suggest 4 checkpoints (milestones) toward it, in order. Each 2-6 words, concrete, lowercase. One per line, no numbers, nothing else.
        """
        ask(prompt, timeout: 7) { [weak self] raw in
            guard let self else { return }
            let lines = raw?.split(separator: "\n").map { $0.trimmingCharacters(in: CharacterSet(charactersIn: " -•*0123456789.)")) }
                .filter { $0.count >= 3 && $0.count < 60 } ?? []
            self.checkpoints = lines.count >= 3 ? Array(lines.prefix(5)) : fallback
            let list = self.checkpoints.enumerated().map { "\($0.offset + 1). \($0.element)" }.joined(separator: "\n")
            self.say("checkpoints I'd use:\n\(list)")
            self.chips([("ok", "looks good"), ("edit", "let me edit"), ("none", "no checkpoints")])
        }
    }

    private func askWhy(afterCheckpoints: Bool = false) {
        step = .why
        say("why does \(name) matter to you? one sentence. I'll bring it up when it's hard.")
        surface?.setTypingHint("so I have something that's just mine")
        chips([("skip", "skip")])
    }

    private func askStep() {
        step = .step
        say("first tiny step. pick one or write your own.")
        offerSteps(name: name, checkpoint: checkpoints.first)
    }

    private func offerSteps(name: String, checkpoint: String?) {
        let fallback = Self.defaultSteps(name: name, checkpoint: checkpoint)
        suggestions = fallback
        thinking()
        let prompt = """
        Shirley's hobby: \(name).\(checkpoint.map { " Next milestone: \"\($0)\"." } ?? "")
        Suggest 3 tiny first steps she could do in 10-20 minutes. Each 2-7 words, lowercase, concrete. One per line, nothing else.
        """
        ask(prompt, timeout: 6) { [weak self] raw in
            guard let self else { return }
            let lines = raw?.split(separator: "\n").map { $0.trimmingCharacters(in: CharacterSet(charactersIn: " -•*0123456789.)")) }
                .filter { $0.count >= 3 && $0.count < 48 } ?? []
            if lines.count >= 2 { self.suggestions = Array(lines.prefix(3)) }
            var c: [(id: String, label: String)] = self.suggestions.enumerated().map { (String($0.offset), $0.element) }
            c.append(("own", "write my own"))
            self.chips(c)
            self.surface?.setTypingHint("or type a tiny step…")
        }
    }

    private func askWhen() {
        step = planMode ? .planWhen : .when
        say("when will you do \"\(tiny)\"?")
        var c: [(id: String, label: String)] = []
        if let free = Self.freeSlot() { c.append(free) }
        c += [("tonight", "tonight"), ("tomorrow", "tomorrow"), ("weekend", "this weekend"), ("pick", "pick a time")]
        chips(c)
    }

    private func afterWhen() {
        if planMode { askPromise(); return }
        if !UserDefaults.standard.bool(forKey: "mycoto.calendarAsked"), !GoogleCalendar.shared.isLinked {
            step = .calendar
            say("want me to use your Google Calendar to suggest good times? link it once in the Obsidian Mycoto (Calendar) and I'll see it too. it works fine without.")
            chips([("sure", "I'll link it"), ("later", "maybe later")])
            return
        }
        askPromise()
    }

    private func askPromise() {
        step = planMode ? .planPromise : .promise
        let label = HobbyLoop.whenLabel(when ?? HobbyLoop.date(for: "tomorrow"))
        say("\"\(tiny)\" · \(label). paw promise?")
        chips([("promise", "🐾 promise"), ("not", "not yet")])
    }

    private func commit() {
        let id = hobbyId ?? saveHobbyOnly()
        if HobbyLoop.shared.commit(hobbyId: id, step: tiny, when: when ?? HobbyLoop.date(for: "tomorrow")) != nil {
            say("promised. it's on the corkboard and the wall. I'll check in after \(HobbyLoop.whenLabel(when ?? Date())).")
            onCommitted?()
        } else {
            say("the board already has three promises, so I saved \(name) without one. finish one and we'll add it.")
        }
        finish()
    }

    @discardableResult
    private func saveHobbyOnly() -> String {
        if let hobbyId { return hobbyId }
        let hobby = HobbyLoop.shared.addHobby(name: name, kind: kind, goal: goal, why: why, checkpoints: kind == .goal ? checkpoints : [])
        hobbyId = hobby.id
        return hobby.id
    }

    private func finish(skipped: Bool = false) {
        if isOnboarding {
            HobbyLoop.shared.onboarded = true
            if skipped { say("okay. tap + new hobby on the corkboard whenever you want.") }
        }
        step = .none
        surface?.clearChips()
        surface?.setTypingHint("type here…")
        onFinished?()
    }

    private func reset() {
        step = .none
        name = ""
        kind = .keep
        goal = nil
        why = nil
        checkpoints = []
        tiny = ""
        when = nil
        hobbyId = nil
        suggestions = []
        waiting = false
        planMode = false
        isOnboarding = false
    }

    // MARK: - Helpers

    private func say(_ text: String) { surface?.mycotoSays(text) }
    private func chips(_ c: [(id: String, label: String)]) { surface?.offerChips(c) }

    private func thinking() {
        waiting = true
        surface?.mycotoSays("…")
    }

    /// Ask the model, with a timeout so the chat never hangs. nil = use the fallback.
    private func ask(_ prompt: String, timeout: TimeInterval, done: @escaping (String?) -> Void) {
        var answered = false
        let finish: (String?) -> Void = { [weak self] raw in
            guard !answered else { return }
            answered = true
            self?.waiting = false
            (self?.surface as? ThinkingRemovable)?.removeThinking()
            done(raw)
        }
        if let whisper {
            whisper(prompt) { result in
                if case .success(let raw) = result { finish(raw) } else { finish(nil) }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + (whisper == nil ? 0.2 : timeout)) { finish(nil) }
    }

    /// "tonight 7:30pm (free)" from Google Calendar, if it's linked.
    static func freeSlot(now: Date = Date()) -> (id: String, label: String)? {
        let cal = Calendar.current
        for offset in 0...1 {
            guard let day = cal.date(byAdding: .day, value: offset, to: now),
                  let slot = GoogleCalendar.shared.freeEvening(on: day, now: now) else { continue }
            let h = cal.component(.hour, from: slot), m = cal.component(.minute, from: slot)
            let time = "\(h % 12 == 0 ? 12 : h % 12)\(m == 0 ? "" : ":\(String(format: "%02d", m))")\(h < 12 ? "am" : "pm")"
            return ("free:\(slot.timeIntervalSince1970)", "\(offset == 0 ? "tonight" : "tomorrow") \(time) (free)")
        }
        return nil
    }

    static func defaultCheckpoints(name: String, goal: String) -> [String] {
        let h = (name + " " + goal).lowercased()
        if h.contains("guitar") || h.contains("song") || h.contains("piano") {
            return ["learn 4 chords", "play the chorus slowly", "play the whole song once", "play it for someone"]
        }
        if h.contains("draw") || h.contains("art") || h.contains("paint") {
            return ["draw every day for a week", "finish one small piece", "try a new medium", "fill a sketchbook page you like"]
        }
        if h.contains("writ") || h.contains("poem") || h.contains("story") {
            return ["write the opening", "finish a messy draft", "revise it once", "share it with one person"]
        }
        if h.contains("read") || h.contains("book") {
            return ["pick the first book", "finish book one", "finish book three", "finish the goal"]
        }
        return ["get set up", "do it three times", "finish one small thing", "show someone"]
    }

    static func defaultSteps(name: String, checkpoint: String?) -> [String] {
        let h = (name + " " + (checkpoint ?? "")).lowercased()
        if h.contains("guitar") || h.contains("chord") { return ["find the chords", "tune the guitar", "10 minutes of one chord"] }
        if h.contains("draw") || h.contains("sketch") { return ["draw one thing on your desk", "10-minute sketch of your hand", "copy a drawing you love"] }
        if h.contains("writ") || h.contains("poem") || h.contains("story") { return ["write one bad paragraph", "reread your last page", "write the first line"] }
        if h.contains("read") || h.contains("book") { return ["read 10 pages", "pick the next book", "read one chapter in bed"] }
        if h.contains("travel") || h.contains("concert") { return ["look up three shows", "save one place to go", "check one weekend trip"] }
        if h.contains("film") || h.contains("movie") { return ["pick tonight's movie", "watch the first 20 minutes", "write one line about it"] }
        return ["10 minutes of \(name)", "set up your \(name) things", "look up one \(name) idea"]
    }
}

/// The chat window can drop the "…" placeholder.
protocol ThinkingRemovable: AnyObject {
    func removeThinking()
}
