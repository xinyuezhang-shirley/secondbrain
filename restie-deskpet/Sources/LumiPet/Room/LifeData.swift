import Foundation

struct LifeSpot {
    let id: String
    let feet: CGPoint
    let facing: Direction
    let pose: String
    let occludersFromZ: Int
}

struct LifeActivity {
    let id: String
    let category: String
    let spot: String
    let altSpots: [String]
    let preconditions: [String]
    let enter: String?
    let loop: String?
    let exit: String?
    let duration: ClosedRange<Double>
    let effects: [String: Any]
    let onExit: [String: Any]
    let cooldown: Double
    let interruptible: Bool
    let base: Double
    let need: String?
    let hobby: Bool
    let tidierDayMultiplier: Double
    let curve: [String: Double]
    let bonuses: [String: Double]
    let interruptOnly: Bool
}

struct LifeNeedDef {
    let id: String
    let start: Double
    let low: Double
    let critical: Double
    let decayAwake: Double
    let decayAsleep: Double
    let decayIdle: Double?
    let decayAlways: Double?
    let lateNightExtra: Double
    let rainExtra: Double
    let longWorkExtra: Double
    let morningBonus: Double
}

struct LifeCatalog {
    let spots: [String: LifeSpot]
    let activities: [LifeActivity]
    let needs: [String: LifeNeedDef]
    let walkSpeed: CGFloat
    let floorY: CGFloat
    let floorX: ClosedRange<CGFloat>
    let rugY: CGFloat
    let wakeHour: Double
    let bedHour: Double
    let mustSleepBy: Double
    let hobbies: [String]
    let decision: ClosedRange<Double>

    static func load() -> LifeCatalog {
        let dataDir = Bundle.main.resourceURL?.appendingPathComponent("room/data")
            ?? URL(fileURLWithPath: "Sources/LumiPet/Resources/room/data")
        let spotsJSON = dict(from: dataDir.appendingPathComponent("spots.json"))
        let actsJSON = dict(from: dataDir.appendingPathComponent("activities.json"))
        let needsJSON = dict(from: dataDir.appendingPathComponent("needs.json"))
        let graphJSON = dict(from: dataDir.appendingPathComponent("walk-graph.json"))

        var spots: [String: LifeSpot] = [:]
        for raw in spotsJSON["spots"] as? [[String: Any]] ?? [] {
            guard let id = raw["id"] as? String else { continue }
            spots[id] = LifeSpot(
                id: id,
                feet: CGPoint(x: num(raw["x"]), y: num(raw["y"])),
                facing: facing(raw["facing"] as? String),
                pose: raw["pose"] as? String ?? "stand",
                occludersFromZ: Int(num(raw["occluders_from_z"], 17))
            )
        }

        var activities: [LifeActivity] = []
        for raw in actsJSON["activities"] as? [[String: Any]] ?? [] {
            guard let id = raw["id"] as? String else { continue }
            let dur = raw["duration_s"] as? [Any] ?? [20, 40]
            let lo = num(dur.first, 20)
            let hi = num(dur.last, lo)
            let anims = raw["animations"] as? [String: Any] ?? [:]
            let effects = raw["effects"] as? [String: Any] ?? [:]
            let onExit = (effects["on_exit"] as? [String: Any]) ?? [:]
            let curveRaw = raw["time_of_day_curve"] as? [String: Any] ?? ["else": 1]
            var curve: [String: Double] = [:]
            for (k, v) in curveRaw { curve[k] = num(v, 1) }
            var bonuses: [String: Double] = [:]
            for (k, v) in raw["context_bonus"] as? [String: Any] ?? [:] { bonuses[k] = num(v, 1) }
            let pres = raw["preconditions"] as? [String] ?? []
            activities.append(LifeActivity(
                id: id,
                category: raw["category"] as? String ?? "day",
                spot: raw["spot"] as? String ?? "rug_center",
                altSpots: raw["alt_spots"] as? [String] ?? [],
                preconditions: pres,
                enter: anims["enter"] as? String,
                loop: anims["loop"] as? String,
                exit: anims["exit"] as? String,
                duration: min(lo, hi)...max(lo, hi),
                effects: effects,
                onExit: onExit,
                cooldown: num(raw["cooldown_s"], 0),
                interruptible: (raw["interruptible"] as? Bool) ?? true,
                base: num(raw["base"], 1),
                need: raw["need"] as? String,
                hobby: (raw["hobby"] as? Bool) ?? false,
                tidierDayMultiplier: num(raw["tidier_day_multiplier"], 1),
                curve: curve,
                bonuses: bonuses,
                interruptOnly: pres.contains(where: { $0.contains("interrupt") || $0.contains("click her") || $0.contains("just ended") })
            ))
        }

        var needs: [String: LifeNeedDef] = [:]
        let needRoot = needsJSON["needs"] as? [String: [String: Any]] ?? [:]
        for (id, raw) in needRoot {
            needs[id] = LifeNeedDef(
                id: id,
                start: num(raw["start"], 50),
                low: num(raw["low"], 35),
                critical: num(raw["critical"], 18),
                decayAwake: num(raw["decay_per_hour_awake"], 0),
                decayAsleep: num(raw["decay_per_hour_asleep"], num(raw["decay_per_hour_always"], 0)),
                decayIdle: raw["decay_per_hour_idle"] == nil ? nil : num(raw["decay_per_hour_idle"]),
                decayAlways: raw["decay_per_hour_always"] == nil ? nil : num(raw["decay_per_hour_always"]),
                lateNightExtra: num(raw["late_night_extra_per_hour_after_21"], 0),
                rainExtra: num(raw["rain_extra_per_hour"], 0),
                longWorkExtra: num(raw["long_work_extra_per_hour"], 0),
                morningBonus: num(raw["morning_bonus_6_to_15"], 0)
            )
        }

        let floor = graphJSON["floor"] as? [String: Any] ?? [:]
        let anchors = actsJSON["anchors"] as? [String: Any] ?? [:]
        let wake = anchors["wake"] as? [String: Any] ?? [:]
        let bed = anchors["bed"] as? [String: Any] ?? [:]
        let bedRange = bed["hour_range"] as? [Any] ?? [22, 22.75]
        let scoring = actsJSON["scoring"] as? [String: Any] ?? [:]
        let interval = scoring["decision_interval_s"] as? [Any] ?? [20, 90]
        let seed = actsJSON["daily_seed"] as? [String: Any] ?? [:]

        return LifeCatalog(
            spots: spots,
            activities: activities,
            needs: needs,
            walkSpeed: CGFloat(num(graphJSON["walk_speed_art_px_per_s"], 110)),
            floorY: CGFloat(num(floor["y"], RoomLayout.floorY)),
            floorX: CGFloat(num(floor["x_min"], 90))...CGFloat(num(floor["x_max"], 1505)),
            rugY: CGFloat(num(floor["rug_y"], 772)),
            wakeHour: num(wake["hour"], 7.5),
            bedHour: num(bedRange.first, 22),
            mustSleepBy: num(anchors["must_sleep_by"], 23.5),
            hobbies: seed["hobby_weights"] as? [String] ?? ["look_window"],
            decision: num(interval.first, 20)...num(interval.last, 90)
        )
    }

    func activity(_ id: String) -> LifeActivity? { activities.first { $0.id == id } }
    func spot(_ id: String) -> LifeSpot? { spots[id] }

    private static func dict(from url: URL) -> [String: Any] {
        guard let data = try? Data(contentsOf: url),
              let obj = try? JSONSerialization.jsonObject(with: data),
              let dict = obj as? [String: Any] else { return [:] }
        return dict
    }

    private static func num(_ value: Any?, _ fallback: Double = 0) -> Double {
        if let n = value as? NSNumber { return n.doubleValue }
        if let d = value as? Double { return d }
        if let i = value as? Int { return Double(i) }
        if let s = value as? String { return Double(s) ?? fallback }
        return fallback
    }

    private static func facing(_ raw: String?) -> Direction {
        switch raw {
        case "left": return .left
        case "right": return .right
        case "back": return .back
        default: return .front
        }
    }
}

struct LifeWorld {
    var now = Date()
    var hour = 12.0
    var elevation = 0.0
    var moonPhase = 0.0
    var raining = false
    var tempC: Double?
    var cloudCover: Double?
    var minutesAfterSunset = 0.0
    var idleSeconds = 0.0
    var appCategory = "other"
    var frontApp = ""
    var musicPlaying = false
    var unread = 0
    var focusActive = false
    var calendarMinutes: Int?
    var occupancyAway = false
    var userReturned = false
    var focusJustEnded = false
    var todayCount = 0
    var nextEventTitle: String?
}

struct LifeMemory: Codable {
    var needs: [String: Double] = [:]
    var awake = true
    var curtains = "open"
    var windowSash = "closed"
    var bed = "made"
    var deskLamp = "off"
    var pendant = "off"
    var monitor = "off"
    var mug = "empty"
    var book = "on_shelf"
    var headphones = "on_hook"
    var plantWater = 80.0
    var seedDate = ""
    var wakeJitter = 0.0
    var chatty = 0.6
    var hobby = "look_window"
    var tidierDay = false
    var recent: [String] = []
    var lastEnded: [String: TimeInterval] = [:]
    var lastPoke: TimeInterval = 0
    var pokeCount = 0
    var spotId = "rug_center"
    var activityId: String?

    static func load(catalog: LifeCatalog, world: LifeWorld) -> LifeMemory {
        if let data = try? Data(contentsOf: MycotoPaths.life),
           var mem = try? JSONDecoder().decode(LifeMemory.self, from: data) {
            mem.rollSeedIfNeeded(catalog: catalog, world: world)
            return mem
        }
        var mem = LifeMemory()
        for (id, def) in catalog.needs { mem.needs[id] = def.start }
        mem.plantWater = mem.needs["plant_care"] ?? 80
        mem.awake = world.elevation > -4
        mem.bed = mem.awake ? "made" : "occupied"
        mem.curtains = mem.awake ? "open" : "closed"
        mem.spotId = mem.awake ? "rug_center" : "in_bed"
        mem.rollSeedIfNeeded(catalog: catalog, world: world)
        return mem
    }

    func save() {
        if let data = try? JSONEncoder().encode(self) {
            try? data.write(to: MycotoPaths.life, options: .atomic)
        }
    }

    mutating func rollSeedIfNeeded(catalog: LifeCatalog, world: LifeWorld) {
        let day = LifeMemory.dayStamp(world.now)
        guard seedDate != day else { return }
        seedDate = day
        wakeJitter = Double.random(in: -45...45)
        chatty = Double.random(in: 0.3...1.0)
        hobby = VaultBrain.shared.hobbyActivity() ?? catalog.hobbies.randomElement() ?? "look_window"
        tidierDay = Double.random(in: 0...1) < 0.35
    }

    static func dayStamp(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }
}
