import Foundation

enum TalkAction: Equatable {
    case company, rest, chat, keepLetter, openToday, openCollection, dismiss, restart, openSkip
    /// Open chat in the keep lane, asking for the next bit of this hobby.
    case trackNext(String)
}

enum TalkStyle {
    case normal, learn, assume, skip
}

/// Level B: short click talk. She never edits the calendar or Reminders from here.
/// Every question goes through MycotoMind so she does not ask it twice.
final class TalkEngine {
    static let shared = TalkEngine()

    enum Phase {
        case idle, asking, ack
    }

    var onAction: ((TalkAction) -> Void)?
    var onChange: (() -> Void)?
    var onAssumption: ((String) -> Void)?
    var whisper: ((String, @escaping (Result<String, Error>) -> Void) -> Void)?

    private(set) var phase: Phase = .idle
    private var line = ""
    private var choices: [(id: String, label: String)] = []
    private var ackUntil = Date.distantPast
    private var draft: AssumptionDraft?
    private var stuckKind: StuckKind = .lockIn
    private var step = 0
    private var lastWorld = LifeWorld()
    private(set) var style: TalkStyle = .normal
    private var lastWindDownDay = ""
    private var openLetterId: String?
    private var pendingWorkId: String?
    private var picker: ((String) -> Void)?

    var statusOverride: String? {
        switch phase {
        case .asking, .ack: return line
        case .idle: return nil
        }
    }

    var talkChoices: [(id: String, label: String)] {
        phase == .asking ? choices : []
    }

    var isIdle: Bool { phase == .idle }

    func consider() {
        if phase == .ack, Date() > ackUntil {
            phase = .idle
            line = ""
            notify()
        }
    }

    func startClick(world: LifeWorld) {
        lastWorld = world
    }

    func startAssumption(world: LifeWorld, kind: StuckKind, correction: String?) {
        VaultBrain.shared.yield()
        lastWorld = world
        stuckKind = kind
        guard let found = AssumptionDraft.untried(kind: kind, world: world, from: step) else {
            // Out of fresh guesses: use what she already agreed to instead of asking again.
            style = .normal
            if let kept = KeepBook.shared.latest {
                finish("I think it's the \"\(kept.phrase)\" thing again. I'm not going to quiz you about it. want me to pick something to skip?")
                onAction?(.openSkip)
            } else {
                finish("I'm out of good guesses. tell me in the mailbox if you want.")
            }
            return
        }
        step = found.step
        present(found.draft)
        guard let whisper else { return }
        whisper(AssumptionDraft.prompt(world: world, kind: kind, last: draft, correction: correction)) { [weak self] result in
            guard let self, self.style == .assume, self.phase == .asking else { return }
            if case .success(let raw) = result {
                let parsed = AssumptionDraft.parse(raw, fallback: found.draft)
                if !MycotoMind.shared.triedPhrase(parsed.phrase) { self.present(parsed) }
            }
        }
    }

    func startToday(world: LifeWorld) {
        style = .normal
        VaultBrain.shared.yield()
        let next = TodayBoard.shared.next(now: world.now)
        let count = TodayBoard.shared.items(now: world.now).count
        let time: String = {
            guard let next else { return "" }
            let f = DateFormatter()
            f.dateFormat = "h:mm"
            return f.string(from: next.at)
        }()
        let text: String
        if let skip = SkipBoard.shared.notice {
            text = "\(count) things today. next is \(next?.title ?? "nothing scheduled"). I'd let \(skip.title) wait."
        } else if let next, count >= 3 {
            text = "packed day. \(count) things. next is \(next.title) at \(time)."
        } else if let next {
            text = "you've got \(next.title) at \(time). I'll sit with you till then if you want."
        } else {
            text = "nothing on the desk. suspicious. sit with you anyway?"
        }
        ask(text, [
            ("company", "sit with me"),
            ("got_it", "I've got it"),
            ("later", "later")
        ])
        onAction?(.openToday)
    }

    func startSkip(_ line: String, openPanel: Bool = true) {
        VaultBrain.shared.yield()
        style = .skip
        var choices = [
            ("skip_ok", "skip it"),
            ("skip_keep", "I'll keep it")
        ]
        if SkipBoard.shared.notice?.restartLine != nil {
            choices.insert(("restart", "tiny restart"), at: 1)
        }
        ask(line, choices)
        if openPanel { onAction?(.openSkip) }
    }

    func startWindDown(evening: Bool) {
        let day = LifeMemory.dayStamp(Date())
        if lastWindDownDay == day { return }
        lastWindDownDay = day
        VaultBrain.shared.yield()
        style = .normal
        if evening {
            ask(
                "I'm fading. bed soon. or I can stay up and be a lamp with feelings.",
                [
                    ("rest", "rest"),
                    ("company", "stay up"),
                    ("later", "later")
                ]
            )
        } else {
            ask(
                "the bed is calling me and it's not even night. I can sit here anyway.",
                [
                    ("company", "sit with me"),
                    ("rest", "rest anyway"),
                    ("later", "later")
                ]
            )
        }
    }

    func startCollection() {
        VaultBrain.shared.yield()
    }

    @discardableResult
    func presentLetterIfUnread() -> Bool {
        guard let letter = VaultBrain.shared.unreadLetter() else { return false }
        startLetter(letter)
        return true
    }

    /// Ask with chips and handle the pick in a closure. Used by the Restie loop.
    func prompt(_ text: String, _ chips: [(id: String, label: String)], style: TalkStyle = .normal, onPick: @escaping (String) -> Void) {
        VaultBrain.shared.yield()
        openLetterId = nil
        pendingWorkId = nil
        self.style = style
        picker = onPick
        ask(text, chips)
    }

    /// A short line with no choices; fades after a few seconds.
    func say(_ text: String) {
        picker = nil
        finish(text)
    }

    /// Clears whatever she is saying.
    func hush() {
        picker = nil
        phase = .idle
        line = ""
        choices = []
        notify()
    }

    var isAsking: Bool { phase == .asking }

    func answer(_ id: String) {
        guard phase == .asking else { return }
        if let handler = picker {
            picker = nil
            phase = .idle
            handler(id)
            if phase == .idle {
                line = ""
                choices = []
                notify()
            }
            return
        }
        let workId = pendingWorkId
        clearOpenMail()
        switch id {
        case "restart":
            if let hobbyId = SkipBoard.shared.notice?.restartHobbyId ?? HobbyBook.shared.stale()?.id {
                MycotoMind.shared.note("restart_taken", hobbyId)
            }
            SkipBoard.shared.accept()
            finish("okay. a tiny one. anywhere is fine.")
            onAction?(.restart)
        case "skip_ok":
            let title = SkipBoard.shared.notice?.title ?? "that"
            SkipBoard.shared.accept()
            finish("done. \(title) is tomorrow's problem. that's my one for today.")
            onAction?(.openSkip)
        case "skip_keep":
            SkipBoard.shared.keep()
            finish("okay, it all stays. I'll stay out of your list today.")
        case "skip_hobby":
            finish("okay. not now.")
        case "work_today", "work_week":
            if let workId {
                let ago: TimeInterval = id == "work_today" ? 0 : 3 * 86400
                HobbyBook.shared.markWorked(workId, note: "you told me", at: Date().timeIntervalSince1970 - ago)
                MycotoMind.shared.note("work_yes", workId)
                MycotoMind.shared.noteAnswer("work:\(workId)", id == "work_today" ? "today" : "this week")
                askNextBit(workId, after: id == "work_today" ? "nice. I knew it." : "okay, this week counts.")
            } else {
                finish("okay. I'll remember.")
            }
        case "work_long":
            if let workId {
                MycotoMind.shared.note("work_no", workId)
                MycotoMind.shared.noteAnswer("work:\(workId)", "a while ago")
                askNextBit(workId, after: "no guilt. it waited for you.")
            } else {
                finish("okay. it'll keep.")
            }
        case "next_keep":
            pendingWorkId = nil
            finish("same next bit, then. I'll check back in a few days, not tomorrow.")
        case "next_smaller", "shrink_yes":
            pendingWorkId = nil
            if let workId, let hobby = HobbyBook.shared.byId(workId) {
                let smaller = PlanGoals.smaller(for: hobby)
                HobbyBook.shared.setNext(workId, smaller)
                MycotoMind.shared.note("next_told", workId)
                MycotoMind.shared.noteAnswer("next:\(workId)", "smaller: \(smaller)")
                finish("smaller it is: \(smaller).")
            } else {
                finish("smaller it is.")
            }
        case "shrink_no":
            pendingWorkId = nil
            if let workId {
                MycotoMind.shared.noteAnswer("next:\(workId)", "keep it as is")
                MycotoMind.shared.note("next_told", workId)
            }
            finish("okay, it stays. I'll stop poking at it.")
        case "next_tell":
            pendingWorkId = nil
            finish("tell me. I'm listening.")
            if let workId { onAction?(.trackNext(workId)) } else { onAction?(.chat) }
        case "yes", "no":
            VaultBrain.shared.answer(id)
            finish(VaultBrain.shared.book.ackLine ?? "okay.")
        case "that's_it":
            if let draft {
                VaultBrain.shared.keepAssumption(draft, approved: true)
                KeepBook.shared.keep(phrase: draft.phrase, claim: draft.claim, source: "room")
                MycotoMind.shared.note("guess_yes", draft.phrase)
                MycotoMind.shared.noteAnswer("guess:\(draft.phrase.lowercased())", "that's it")
                step = 0
                finish("thought so. I'll keep \"\(draft.phrase)\" in mind when I pick what you can skip.")
            } else {
                step = 0
                finish("okay. keeping that.")
            }
        case "not_quite":
            if let draft {
                VaultBrain.shared.keepAssumption(draft, approved: false)
                MycotoMind.shared.note("guess_no", draft.phrase)
                MycotoMind.shared.noteAnswer("guess:\(draft.phrase.lowercased())", "not quite")
            }
            step += 1
            finish("hm. okay. different guess.")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
                guard let self else { return }
                self.startAssumption(
                    world: self.lastWorld,
                    kind: self.stuckKind,
                    correction: "not quite. The phrase \(self.draft?.phrase ?? "") was wrong."
                )
            }
        case "something_else":
            finish("tell me in the mailbox, then.")
            onAction?(.chat)
        case "company":
            finish("okay. I'll stay close.")
            onAction?(.company)
        case "rest":
            finish("goodnight. wake me if something's on fire.")
            onAction?(.rest)
        case "talk":
            finish("mailbox, then.")
            onAction?(.chat)
        case "shelf":
            finish("the shelf is this way.")
            onAction?(.openCollection)
        case "keep":
            finish("okay. I'll leave it.")
            onAction?(.keepLetter)
        case "got_it":
            finish("okay. the day is yours.")
            onAction?(.dismiss)
        default:
            if style == .learn {
                VaultBrain.shared.answer("later")
            }
            if let workId {
                MycotoMind.shared.noteAnswer("work:\(workId)", "later")
            }
            pendingWorkId = nil
            finish("later is fine.")
            onAction?(.dismiss)
        }
    }

    private func askNextBit(_ hobbyId: String, after: String) {
        guard let hobby = HobbyBook.shared.byId(hobbyId) else {
            pendingWorkId = nil
            finish(after)
            return
        }
        pendingWorkId = hobbyId
        style = .normal
        let short = hobby.restart.count > 22 ? String(hobby.restart.prefix(20)) + "…" : hobby.restart
        let streak = MycotoMind.shared.notYetStreak(hobbyId)
        let lead = streak >= 1
            ? "\(after) I think the next bit is too big. I have: \(hobby.restart). smaller?"
            : "\(after) the next bit of \(hobby.name) is: \(hobby.restart). how do you want it?"
        MycotoMind.shared.noteAsked("next:\(hobbyId)", "how do you want the next bit of \(hobby.name)?")
        ask(lead, [
            ("next_keep", "same: \(short)"),
            ("next_smaller", "smaller"),
            ("next_tell", "I'll tell you")
        ])
    }

    private func present(_ next: AssumptionDraft) {
        draft = next
        onAssumption?(next.claim)
        style = .assume
        MycotoMind.shared.noteAsked("guess:\(next.phrase.lowercased())", "is it \"\(next.phrase)\"?")
        ask(next.mailLine, [
            ("that's_it", "that's it"),
            ("not_quite", "not quite"),
            ("something_else", "something else")
        ])
    }

    private func startLetter(_ letter: MycotoLetter) {
        openLetterId = letter.id
        if letter.kind == "work" || letter.kind == "shrink" {
            style = .normal
            pendingWorkId = letter.claim
            if letter.kind == "shrink" {
                ask(letter.body, [
                    ("shrink_yes", "smaller is good"),
                    ("next_tell", "I'll pick"),
                    ("shrink_no", "keep it")
                ])
            } else {
                ask(letter.body, [
                    ("work_today", "today"),
                    ("work_week", "this week"),
                    ("work_long", "a while ago")
                ])
            }
            return
        }
        if letter.kind == "learn" {
            style = .learn
            if letter.claim == "hobby-gap" {
                ask(letter.body, [
                    ("talk", "tell me"),
                    ("later", "later")
                ])
                return
            }
            if let id = letter.claim {
                _ = VaultBrain.shared.prepareLearn(id)
            }
            ask(letter.body, [
                ("yes", "that's me"),
                ("no", "not like that"),
                ("later", "later")
            ])
            return
        }
        let assumption = letter.kind == "assumption" || AssumptionDraft.looksLikeDump(letter.body)
        if assumption {
            let parsed = AssumptionDraft.parse(letter.body, fallback: AssumptionDraft(
                claim: letter.claim ?? letter.body,
                phrase: letter.phrase ?? "",
                question: letter.body
            ))
            if MycotoMind.shared.lastAnswer("guess:\(parsed.phrase.lowercased())") != nil
                || KeepBook.shared.phrases.contains(where: { $0.lowercased() == parsed.phrase.lowercased() }) {
                VaultBrain.shared.markLetterRead(letter.id)
                openLetterId = nil
                return
            }
            draft = parsed
            style = .assume
            ask(parsed.mailLine, [
                ("that's_it", "that's it"),
                ("not_quite", "not quite"),
                ("later", "later")
            ])
            return
        }
        VaultBrain.shared.markLetterRead(letter.id)
        openLetterId = nil
    }

    private func clearOpenMail() {
        if let openLetterId {
            VaultBrain.shared.markLetterRead(openLetterId)
            self.openLetterId = nil
        }
        if style == .skip {
            SkipBoard.shared.markRead()
        }
    }

    private func ask(_ text: String, _ next: [(id: String, label: String)]) {
        line = text
        choices = next
        phase = .asking
        notify()
    }

    private func finish(_ text: String) {
        line = text
        choices = []
        phase = .ack
        ackUntil = Date().addingTimeInterval(6)
        notify()
    }

    private func notify() { onChange?() }
}
