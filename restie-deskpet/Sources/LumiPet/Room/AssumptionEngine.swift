import Foundation

struct AssumptionMemory: Codable {
    var id: String
    var claim: String
    var phrase: String
    var status: InterestStatus
    var askedAt: TimeInterval?
}

enum StuckKind: String {
    case lockIn, coverTime, smallBits, social
}

enum StuckSense {
    static func isStuck(_ world: LifeWorld) -> Bool {
        if world.occupancyAway { return false }
        if world.hour < 8 || world.hour >= 24 { return false }
        let grazing = world.appCategory == "media" || world.appCategory == "browser"
        let workHours = world.hour >= 9 && world.hour < 23
        if grazing, workHours { return true }
        if world.idleSeconds > 240, (world.calendarMinutes ?? 999) <= 90 { return true }
        return false
    }

    static func kind(_ world: LifeWorld) -> StuckKind {
        if world.appCategory == "media" || world.appCategory == "browser" {
            if world.todayCount >= 2 || world.calendarMinutes != nil { return .coverTime }
            if VaultBrain.shared.approves("writing") { return .lockIn }
            return .smallBits
        }
        return .lockIn
    }
}

struct AssumptionDraft {
    var claim: String
    var phrase: String
    var question: String

    static func local(kind: StuckKind, world: LifeWorld, step: Int) -> AssumptionDraft {
        let list = chain(kind: kind, world: world)
        return list[min(step, list.count - 1)]
    }

    /// First guess in the chain she has not already tried or had confirmed.
    static func untried(kind: StuckKind, world: LifeWorld, from step: Int = 0) -> (draft: AssumptionDraft, step: Int)? {
        let list = chain(kind: kind, world: world)
        let kept = Set(KeepBook.shared.phrases.map { $0.lowercased() })
        for i in step..<list.count {
            let phrase = list[i].phrase.lowercased()
            if kept.contains(phrase) || MycotoMind.shared.triedPhrase(phrase) { continue }
            return (list[i], i)
        }
        return nil
    }

    static func chain(kind: StuckKind, world: LifeWorld) -> [AssumptionDraft] {
        let app = world.frontApp.isEmpty ? "this" : world.frontApp
        let event = world.nextEventTitle ?? "the next thing"
        let chain: [AssumptionDraft]
        switch kind {
        case .lockIn:
            chain = [
                AssumptionDraft(
                    claim: "I think this is not boredom. I think locking in means you have to actually understand it, and \(app) does not ask that.",
                    phrase: "having to understand it",
                    question: "Does \"having to understand it\" capture why locking in feels heavy, or is it something else?"
                ),
                AssumptionDraft(
                    claim: "I think when you say you do not have time, you mean you do not want to commit your attention right now.",
                    phrase: "not wanting to commit attention",
                    question: "Is \"I don't want to commit my attention\" closer than \"I don't have time\"?"
                ),
                AssumptionDraft(
                    claim: "I think \(app) is many small bits that add up to the same hour, without the feeling of starting.",
                    phrase: "many small bits",
                    question: "Is it the pile of small bits, or something else?"
                )
            ]
        case .coverTime:
            chain = [
                AssumptionDraft(
                    claim: "I think \(event) is not why you opened \(app). I think \"no time\" is covering \"I don't want to lock in.\"",
                    phrase: "no time as a cover",
                    question: "When you put it off, is \"no time\" the real sentence, or a cover?"
                ),
                AssumptionDraft(
                    claim: "I think locking in on \(event) would mean you have to understand it. \(app) lets you start without deciding.",
                    phrase: "starting without deciding",
                    question: "Does \"I can start without deciding\" fit \(app) better than the work?"
                ),
                AssumptionDraft(
                    claim: "I think the day is full, and a full day makes locking in look like another task, even if you care.",
                    phrase: "another task",
                    question: "Does \"another task\" describe how the work feels tonight, or something else?"
                )
            ]
        case .smallBits:
            chain = [
                AssumptionDraft(
                    claim: "I think you are spending the same attention in smaller pieces so it does not feel like locking in.",
                    phrase: "smaller pieces",
                    question: "Is it that the small pieces do not ask anything of you, or something else?"
                ),
                AssumptionDraft(
                    claim: "I think \(app) has no expectation. The paper, the poem, the plan — those do.",
                    phrase: "no expectation",
                    question: "Does \"no expectation\" capture why this is easier?"
                )
            ]
        case .social:
            chain = [
                AssumptionDraft(
                    claim: "I think the work is easier with someone else because then it is not only you and the expectation.",
                    phrase: "easier with someone",
                    question: "Is it the social part, or just not being alone with the task?"
                )
            ]
        }
        return chain
    }

    static func prompt(world: LifeWorld, kind: StuckKind, last: AssumptionDraft?, correction: String?) -> String {
        let known = String((VaultBrain.shared.approvedLabels() + MycotoMind.shared.insights()).joined(separator: "; ").prefix(360))
        let lastLine = last.map { "Last guess: \($0.claim) Phrase: \($0.phrase)" } ?? "none"
        let fix = correction ?? "none"
        return """
        You are Mycoto, Shirley's pixel roommate. Right now you make one careful guess about why Shirley is stuck.
        Facts only, do not invent:
        - front app: \(world.frontApp.isEmpty ? world.appCategory : world.frontApp) (\(world.appCategory))
        - next event: \(world.nextEventTitle ?? "none")
        - things today: \(world.todayCount)
        - idle seconds: \(Int(world.idleSeconds))
        - hour: \(Int(world.hour))
        - known: \(known.isEmpty ? "none confirmed" : known)
        - stuck kind hint: \(kind.rawValue)
        - \(lastLine)
        - Shirley said: \(fix)
        Write four lines, nothing else:
        ASSUMPTION: one or two short sentences, you speaking to Shirley. Start from yourself ("I do this too when…"), then the guess. Dry, specific, caring. No greeting.
        PHRASE: the 2-6 word claim being tested
        QUESTION: one discriminating question: does that phrase capture it, or something else?
        RULES: falsifiable guess, different from any guess she already rejected. Do not ask how she feels. Do not ask about hobbies.
        """
    }

    var mailLine: String {
        let bit = phrase.isEmpty ? "this" : phrase
        return "you've been circling for a bit. I do that too. my guess: it's \"\(bit)\". close?"
    }

    static func parse(_ raw: String, fallback: AssumptionDraft) -> AssumptionDraft {
        let claim = field("ASSUMPTION", in: raw) ?? fallback.claim
        let phrase = field("PHRASE", in: raw) ?? fallback.phrase
        let question = field("QUESTION", in: raw) ?? fallback.question
        if claim.count < 12 { return fallback }
        return AssumptionDraft(claim: clean(claim), phrase: clean(phrase), question: clean(question))
    }

    static func looksLikeDump(_ text: String) -> Bool {
        let upper = text.uppercased()
        return upper.contains("PHRASE:") || upper.contains("QUESTION:") || upper.contains("ASSUMPTION:")
    }

    static func clean(_ text: String) -> String {
        var t = text
        for tag in ["ASSUMPTION:", "PHRASE:", "QUESTION:", "RULES:"] {
            t = t.replacingOccurrences(of: tag, with: " ", options: .caseInsensitive)
        }
        while t.contains("  ") { t = t.replacingOccurrences(of: "  ", with: " ") }
        return t.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func field(_ name: String, in raw: String) -> String? {
        let ns = raw as NSString
        let upper = raw.uppercased() as NSString
        let start = upper.range(of: name + ":")
        guard start.location != NSNotFound else { return nil }
        let loc = start.location + start.length
        var end = ns.length
        for tag in ["ASSUMPTION:", "PHRASE:", "QUESTION:", "RULES:"] {
            let rest = NSRange(location: loc, length: ns.length - loc)
            let found = upper.range(of: tag, options: [], range: rest)
            if found.location != NSNotFound, found.location < end {
                end = found.location
            }
        }
        let value = ns.substring(with: NSRange(location: loc, length: end - loc))
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return value.isEmpty ? nil : value
    }
}
