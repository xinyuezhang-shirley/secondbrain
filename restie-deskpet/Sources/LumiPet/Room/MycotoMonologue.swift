import Foundation

enum MycotoMonologue {
    static func line(
        life: RoomLife,
        memory: LifeMemory,
        world: LifeWorld,
        catalog: LifeCatalog,
        pendingSpot: String?,
        poking: Bool,
        rotate: Int
    ) -> String {
        rotateSalt = rotate
        if life.presence == .away {
            return pick([
                "Mycoto stepped out. The room is keeping her seat warm.",
                "Mycoto will be right back. She always is.",
                "Mycoto left a quiet little room behind her."
            ], salt: "away")
        }
        if life.presence == .leaving {
            return "Mycoto is heading for the door. Don't wait up."
        }
        if life.presence == .entering {
            return "Mycoto is home. She missed her little room."
        }
        if poking {
            return pick([
                "Mycoto! Hey!! She was not ready for that poke.",
                "Mycoto squeaks. That was a very important tap.",
                "Mycoto says hi with her whole tiny body."
            ], salt: "poke")
        }
        if life.pose == .walk {
            return walkLine(to: pendingSpot ?? memory.activityId ?? life.spotId)
        }
        if isResting(life: life, memory: memory) {
            if memory.activityId == "nap", let line = activityLine("nap", world: world) { return line }
            return sleepLine(world: world, catalog: catalog, memory: memory)
        }
        if let id = memory.activityId ?? life.activityId {
            if id == "sleep" || id == "go_to_bed" {
                return sleepLine(world: world, catalog: catalog, memory: memory)
            }
            if let personal = ShirleyDay.line(activity: id, world: world) { return personal }
            if let line = activityLine(id, world: world, curtains: memory.curtains) { return line }
        }
        return idleLine(life: life, memory: memory, world: world)
    }

    static func isResting(life: RoomLife, memory: LifeMemory) -> Bool {
        let id = memory.activityId ?? life.activityId
        if id == "wake_up" || id == "night_look" || id == "read_bed" || id == "keep_company" { return false }
        if !memory.awake { return true }
        if life.pose == .sleep, id == nil || id == "sleep" || id == "go_to_bed" || id == "nap" { return true }
        return false
    }

    private static func sleepHours(world: LifeWorld, catalog: LifeCatalog, memory: LifeMemory) -> Int {
        let wake = catalog.wakeHour + memory.wakeJitter / 60
        var hours = wake - world.hour
        if hours <= 0 { hours += 24 }
        return max(1, min(12, Int(hours.rounded())))
    }

    private static func sleepLine(world: LifeWorld, catalog: LifeCatalog, memory: LifeMemory) -> String {
        let hours = sleepHours(world: world, catalog: catalog, memory: memory)
        if hours <= 2 {
            return pick([
                "Mycoto is stealing a few more minutes of sleep. Just a few.",
                "Mycoto is almost awake. The blanket disagrees.",
                "Mycoto is still tucked in. Morning can wait one more blink."
            ], salt: "sleep.late.\(hours)")
        }
        return pick([
            "Mycoto is tired of her long long day. She needs \(hours) hours of sleep now.",
            "Mycoto is tucked in after a long long day. She needs \(hours) hours of sleep now.",
            "Shh. Mycoto is charging her little heart. She needs \(hours) hours of sleep now.",
            "Mycoto is dreaming small dreams. Please keep the lights soft.",
            "Mycoto had a long long day. The pillow won. She needs \(hours) hours of sleep now."
        ], salt: "sleep.\(hours / 2)")
    }

    private static func walkLine(to dest: String) -> String {
        switch dest {
        case "in_bed", "bed_sitting", "bed_side", "bed":
            return "Mycoto is toddling to bed. The pillow is calling."
        case "desk_chair", "desk", "mug", "lamp_reach":
            return "Mycoto is walking to her desk. Important tiny work awaits."
        case "window", "plant":
            return "Mycoto is going to the window. She has weather to inspect."
        case "bookshelf":
            return "Mycoto is heading for the books. Knowledge, but make it cozy."
        case "door":
            return "Mycoto is walking to the door. A very serious errand."
        case "rug_center", "rug_sitting", "rug":
            return "Mycoto is crossing the rug like it is a whole journey."
        default:
            return pick([
                "Mycoto is on her way. Tiny steps, big feelings.",
                "Mycoto is walking. The floor is lava-adjacent, but she is brave."
            ], salt: dest)
        }
    }

    private static func activityLine(_ id: String, world: LifeWorld, curtains: String = "open") -> String? {
        switch id {
        case "wake_up":
            return "Mycoto is waking up. Hair first, thoughts later."
        case "open_curtains":
            return "Mycoto is opening the curtains. Good morning, little sun."
        case "close_curtains":
            return "Mycoto is closing the curtains. The night can stay outside."
        case "open_window":
            return "Mycoto is letting a little air in. Freshness for her lungs."
        case "close_window":
            return "Mycoto is shutting the window. Cozy stays in."
        case "water_plants":
            return "Mycoto is watering her plant. Drink up, leafy friend."
        case "make_tea":
            return "Mycoto is making tea. Steam means she is taking care of herself."
        case "make_bed":
            return "Mycoto is making the bed. A tidy blanket, a tidier heart."
        case "sketch":
            return "Mycoto is sketching. Doodle first, masterpiece maybe."
        case "read_shelf":
            return "Mycoto is reading by the shelf. One more page. One more."
        case "read_bed":
            return "Mycoto is reading in bed. The book is winning, barely."
        case "read_rug":
            return "Mycoto is reading on the rug. Floor picnic, but for stories."
        case "listen_music":
            return world.musicPlaying
                ? "Mycoto is dancing to your song. She saved you a beat."
                : "Mycoto is humming to herself. Private concert, plus one."
        case "look_window", "look_moon":
            if curtains == "closed" {
                return "Mycoto is at the window, but the curtains are closed. No sky for her."
            }
            return world.raining
                ? "Mycoto is watching the rain. Each drop gets a little wave."
                : "Mycoto is looking out the window. The sky is doing a show."
        case "nap":
            return "Mycoto is napping. A tiny reboot in the middle of the day."
        case "doze_desk":
            return "Mycoto dozed off at her desk. The work can whisper."
        case "tidy":
            return "Mycoto is tidying. Every book has a home and she knows it."
        case "check_mail":
            return world.unread >= 5
                ? "Mycoto is checking the mail. So many letters! She is slightly overwhelmed."
                : "Mycoto is peeking at the mail slot. Anything for her?"
        case "sit_think":
            return "Mycoto is thinking. It looks like sitting, but it is work."
        case "lamp_on":
            return "Mycoto is turning on the lamp. Warm light, please."
        case "pendant_on":
            return "Mycoto clicked the hanging light. The room got softer."
        case "journal":
            if let thought = MycotoDiary.shared.latest {
                return "Mycoto wrote: \(thought)"
            }
            return "Mycoto is writing in her journal. Today was a lot. She is keeping it."
        case "work_computer":
            if let thought = MycotoDiary.shared.latest, thought.count < 120 {
                return "Mycoto is at her laptop. \(thought)"
            }
            return pick([
                "Mycoto is doing computer work. Click click, very employed.",
                "Mycoto is at her desk. The monitor has her full tiny attention.",
                "Mycoto is working. She will stretch later. She promises."
            ], salt: "work")
        case "go_to_bed":
            return "Mycoto is getting into bed. The day can clock out now."
        case "sleep":
            return nil
        case "keep_company":
            return "Mycoto is keeping you company. She will stay up a little with you."
        case "night_look":
            return "Mycoto woke up just to check on you. Hi. Sleep is still happening."
        case "get_water":
            return "Mycoto got up for water. Even sleepy girls have thirst."
        case "wave":
            return "Mycoto is waving. She saw you come back."
        case "poke_happy":
            return "Mycoto is delighted. That poke was a gift."
        case "poke_flustered":
            return "Mycoto is flustered. Too many pokes! She is still fond of you."
        case "calendar_nudge":
            if let title = world.nextEventTitle {
                return "Mycoto thinks you have \(title) soon. She will not change the calendar."
            }
            return "Mycoto thinks you have somewhere to be. She is being polite about it."
        case "peek_door":
            return "Mycoto peeked at the door. Just making sure you are still out there."
        case "stretch_after_focus":
            return "Mycoto is stretching after all that focus. Arms up, brain down."
        default:
            return nil
        }
    }

    private static func idleLine(life: RoomLife, memory: LifeMemory, world: LifeWorld) -> String {
        if world.raining {
            return "Mycoto is listening to the rain. Soft weather, soft thoughts."
        }
        if (memory.needs["energy"] ?? 80) < 30 {
            return "Mycoto is running on crumbs of energy. A sit is a plan."
        }
        if world.hour >= 21 {
            return "Mycoto is winding down. The night is getting fluffy."
        }
        if world.hour < 9 {
            return "Mycoto is easing into the morning. No sudden moves."
        }
        if StuckSense.isStuck(world), AssumptionDraft.untried(kind: StuckSense.kind(world), world: world) != nil {
            return "Mycoto is pretending not to notice you circling."
        }
        if world.todayCount >= 3 {
            return "Mycoto glanced at the desk. Packed day. She is staying out of the calendar."
        }
        if let title = world.nextEventTitle, world.calendarMinutes ?? 999 <= 60 {
            return "Mycoto saw \(title) on the desk. Soon."
        }
        let projects = MycotoMind.shared.projects
        if !projects.isEmpty, rotateSalt % 4 == 0 {
            let mine = projects[rotateSalt % projects.count]
            return "Mycoto is thinking about \(mine.project). it's \(MycotoMind.stage(mine))."
        }
        switch life.spotId {
        case "in_bed", "bed_sitting":
            return "Mycoto is sitting up in bed. Not asleep. Just having a think."
        case "desk_chair":
            return "Mycoto is parked at her desk. She looks professionally small."
        case "window":
            return "Mycoto is lingering by the window. Cloud inspection in progress."
        case "rug_center", "rug_sitting":
            return "Mycoto is on the rug. This is her favorite nowhere."
        case "bookshelf":
            return "Mycoto is hovering by the books. Choosing is half the fun."
        default:
            return pick([
                "Mycoto is existing, gently.",
                "Mycoto is having a little moment. It does not need a name.",
                "Mycoto is here. That is the whole update."
            ], salt: life.spotId)
        }
    }

    private static var rotateSalt = 0

    private static func pick(_ lines: [String], salt: String) -> String {
        guard !lines.isEmpty else { return "Mycoto is here." }
        let key = "\(salt).\(rotateSalt)"
        var hash: UInt64 = 5381
        for byte in key.utf8 {
            hash = hash &* 33 &+ UInt64(byte)
        }
        return lines[Int(hash % UInt64(lines.count))]
    }
}
