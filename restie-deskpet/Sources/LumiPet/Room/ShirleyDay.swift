import Foundation

/// Mycoto lives Shirley's day: the same work, hobbies, and doubts.
enum ShirleyDay {
    static func preferredActivity(world: LifeWorld, mem: LifeMemory) -> String? {
        if !mem.awake { return nil }
        if world.focusActive { return "work_computer" }
        if world.appCategory == "focus", world.idleSeconds < 180 { return "work_computer" }
        let app = world.frontApp.lowercased()
        if app.contains("lightroom") || app.contains("photos") || app.contains("affinity") || app.contains("procreate") {
            return "sketch"
        }
        if app.contains("obsidian") || app.contains("pages") {
            return world.hour >= 21 ? "journal" : "read_shelf"
        }
        // She acts out the hobby you logged most recently.
        if let recent = HobbyLoop.shared.mostRecent,
           let hobby = HobbyBook.shared.hobbies.first(where: { $0.name.lowercased() == recent.name.lowercased() }) {
            return activity(for: hobby, hour: world.hour)
        }
        if StuckSense.isStuck(world) { return "sit_think" }
        if let keep = KeepBook.shared.latest, world.hour >= 20 {
            if keep.phrase.lowercased().contains("understand") || keep.claim.lowercased().contains("lock") {
                return "sit_think"
            }
        }
        if let hobby = HobbyBook.shared.stale() {
            return activity(for: hobby, hour: world.hour)
        }
        return nil
    }

    static func activity(for hobby: Hobby, hour: Double) -> String {
        let id = hobby.id
        if id.contains("draw") || id.contains("photo") { return "sketch" }
        if id.contains("poem") || id.contains("writ") || id.contains("character") {
            return hour >= 21 ? "journal" : (hour < 12 ? "read_shelf" : "work_computer")
        }
        if id.contains("travel") { return "look_window" }
        if id.contains("film") || id.contains("read") { return hour >= 20 ? "read_bed" : "read_shelf" }
        return "sit_think"
    }

    static func scoreBonus(actId: String, world: LifeWorld, mem: LifeMemory) -> Double {
        if let pref = preferredActivity(world: world, mem: mem), pref == actId { return 2.8 }
        var bonus = 1.0
        for hobby in HobbyBook.shared.hobbies {
            if activity(for: hobby, hour: world.hour) == actId {
                bonus = max(bonus, hobby.source == .told || hobby.nextTold ? 1.9 : 1.45)
            }
        }
        if actId == "sit_think", KeepBook.shared.latest != nil { bonus = max(bonus, 1.6) }
        if actId == "nap" || actId == "doze_desk" { bonus *= 0.35 }
        if actId == "go_to_bed", world.hour < 21 { bonus *= 0.05 }
        return bonus
    }

    static func line(activity: String, world: LifeWorld) -> String? {
        let matches = HobbyBook.shared.hobbies.filter { self.activity(for: $0, hour: world.hour) == activity }
        let hobby = matches.first ?? HobbyBook.shared.stale()
        let mine = hobby.map { MycotoMind.shared.craft(for: $0) }
        let project = mine?.project
        let stage = mine.map { MycotoMind.stage($0) }
        let worry = KeepBook.shared.latest?.phrase
        switch activity {
        case "work_computer":
            if world.appCategory == "focus" || world.focusActive {
                return pick([
                    "Mycoto is working too, very seriously. no talking at the desk.",
                    "Mycoto is matching your focus. she has a tiny deadline of her own."
                ], "work.focus")
            }
            if let project, let stage {
                return "Mycoto is at the desk on \(project). status: \(stage)."
            }
            return "Mycoto is typing something. she won't say what yet."
        case "sketch":
            if let project, let stage {
                return "Mycoto is sketching for \(project). it's \(stage)."
            }
            return "Mycoto is sketching. the eraser is doing most of the work."
        case "read_shelf", "read_bed", "read_rug":
            if let project {
                return pick([
                    "Mycoto is reading. officially, it's research for \(project).",
                    "Mycoto found a good sentence and is reading it again."
                ], "read")
            }
            return "Mycoto is reading. one more page. one more."
        case "journal":
            if let project {
                return "Mycoto is writing. some of it is for \(project), some of it is about you."
            }
            return "Mycoto is writing the day down before it gets away."
        case "sit_think":
            if let worry {
                return "Mycoto is chewing on \"\(worry)\" so you don't have to."
            }
            if let project {
                return "Mycoto is staring at \(project). it is staring back."
            }
            return "Mycoto is thinking. it looks like sitting, but it's work."
        case "look_window", "look_moon":
            if let hobby, hobby.id.contains("travel"), let project {
                return "Mycoto is at the window, adding a pin to \(project)."
            }
            return nil
        case "listen_music":
            return world.musicPlaying
                ? "Mycoto is in your song with you. she knows maybe one word."
                : nil
        default:
            return nil
        }
    }

    static func diaryContext() -> String {
        let mine = MycotoMind.shared.craftLines().prefix(3).joined(separator: "; ")
        let souvenir = KeepsakeBook.shared.recent.first.map { "\($0.title) (\($0.spoken))" } ?? "nothing yet"
        let shirley = HobbyBook.shared.hobbies.prefix(3).map(\.name).joined(separator: ", ")
        return """
        Your own projects: \(mine.isEmpty ? "none yet" : mine).
        Last thing you brought back: \(souvenir).
        Shirley's hobbies (you share them): \(shirley.isEmpty ? "none yet" : shirley).
        """
    }

    private static func pick(_ lines: [String], _ salt: String) -> String {
        var hash: UInt64 = 5381
        let key = salt + String(Int(Date().timeIntervalSince1970 / 40))
        for byte in key.utf8 { hash = hash &* 33 &+ UInt64(byte) }
        return lines[Int(hash % UInt64(lines.count))]
    }
}
