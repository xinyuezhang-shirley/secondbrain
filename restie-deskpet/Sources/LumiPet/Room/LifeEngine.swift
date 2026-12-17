import Foundation

enum LifeEngine {
    static func decay(_ mem: inout LifeMemory, catalog: LifeCatalog, world: LifeWorld, dt: TimeInterval, idle: Bool) {
        guard dt > 0 else { return }
        let hours = dt / 3600
        for (id, def) in catalog.needs {
            var rate = mem.awake ? def.decayAwake : def.decayAsleep
            if let always = def.decayAlways { rate = always }
            if idle, let idleRate = def.decayIdle { rate = idleRate }
            if id == "energy", world.hour >= 21, mem.awake { rate += def.lateNightExtra }
            if id == "calm" {
                if world.raining { rate += def.rainExtra }
                if mem.activityId == "work_computer" { rate += def.longWorkExtra }
            }
            if id == "focus_urge", mem.awake, world.hour >= 6, world.hour < 15 {
                rate -= def.morningBonus
            }
            var value = (mem.needs[id] ?? def.start) - rate * hours
            value = min(100, max(0, value))
            mem.needs[id] = value
        }
        mem.plantWater = mem.needs["plant_care"] ?? mem.plantWater
        if mem.mug == "steaming", let last = mem.lastEnded["make_tea"], world.now.timeIntervalSince1970 - last > 1800 {
            mem.mug = "cold"
        }
    }

    static func pick(
        catalog: LifeCatalog,
        mem: LifeMemory,
        world: LifeWorld,
        forced: String? = nil
    ) -> LifeActivity? {
        if let forced, let act = catalog.activity(forced), eligible(act, catalog: catalog, mem: mem, world: world) {
            return act
        }
        if !mem.awake, world.hour >= catalog.wakeHour + mem.wakeJitter / 60 {
            return catalog.activity("wake_up")
        }
        if mem.awake, world.hour >= catalog.mustSleepBy {
            return catalog.activity("go_to_bed")
        }
        var scored: [(LifeActivity, Double)] = []
        for act in catalog.activities where !act.interruptOnly {
            guard eligible(act, catalog: catalog, mem: mem, world: world) else { continue }
            let s = score(act, catalog: catalog, mem: mem, world: world)
            if s > 0.05 { scored.append((act, s)) }
        }
        scored.sort { $0.1 > $1.1 }
        let top = Array(scored.prefix(3))
        guard !top.isEmpty else {
            return mem.awake ? catalog.activity("sit_think") ?? catalog.activity("look_window") : catalog.activity("sleep")
        }
        let total = top.reduce(0) { $0 + $1.1 }
        var tick = Double.random(in: 0..<max(total, 0.001))
        for (act, s) in top {
            tick -= s
            if tick <= 0 { return act }
        }
        return top[0].0
    }

    static func applyStart(_ act: LifeActivity, mem: inout LifeMemory, at now: Date) {
        apply(act.effects, mem: &mem, at: now)
        if act.id == "poke_happy" || act.id == "poke_flustered" {
            mem.lastPoke = now.timeIntervalSince1970
            mem.pokeCount += 1
        }
    }

    static func applyEnd(_ act: LifeActivity, mem: inout LifeMemory, at now: Date) {
        apply(act.onExit, mem: &mem, at: now)
        mem.lastEnded[act.id] = now.timeIntervalSince1970
        mem.recent.append(act.id)
        if mem.recent.count > 20 { mem.recent.removeFirst(mem.recent.count - 20) }
        mem.activityId = nil
    }

    static func duration(_ act: LifeActivity, world: LifeWorld, mem: LifeMemory, catalog: LifeCatalog) -> TimeInterval {
        if act.id == "sleep" {
            let wake = catalog.wakeHour + mem.wakeJitter / 60
            var hours = wake - world.hour
            if hours <= 0 { hours += 24 }
            let hold = min(max(hours * 3600, 1200), 3 * 3600)
            return hold
        }
        if act.id == "work_computer", world.focusActive || world.appCategory == "focus" {
            return Double.random(in: 700...1600)
        }
        if act.hobby {
            let lo = max(act.duration.lowerBound, 90)
            let hi = min(max(act.duration.upperBound * 2, 240), 900)
            return Double.random(in: lo...max(lo, hi))
        }
        return Double.random(in: act.duration)
    }

    static func pressure(need: String?, mem: LifeMemory, catalog: LifeCatalog) -> Double {
        guard let need, let def = catalog.needs[need] else { return 1 }
        let value = mem.needs[need] ?? def.start
        let low = max(def.low, 0.001)
        let crit = max(def.critical, 0.001)
        return max(0, (low - value) / low) + 1.5 * max(0, (crit - value) / crit)
    }

    private static func score(_ act: LifeActivity, catalog: LifeCatalog, mem: LifeMemory, world: LifeWorld) -> Double {
        let hourKey = String(Int(world.hour.rounded(.down)))
        let curve = act.curve[hourKey] ?? act.curve["else"] ?? 1
        var novelty = 1.0
        if mem.recent.contains(act.id) { novelty *= 0.15 }
        if onCooldown(act, mem: mem, now: world.now) { novelty *= 0.05 }
        var bonus = 1.0
        for (expr, mul) in act.bonuses where eval(expr, catalog: catalog, mem: mem, world: world) {
            bonus *= mul
        }
        if act.hobby, act.id == mem.hobby { bonus *= 1.4 }
        bonus *= ShirleyDay.scoreBonus(actId: act.id, world: world, mem: mem)
        if act.tidierDayMultiplier > 1, mem.tidierDay { bonus *= act.tidierDayMultiplier }
        let press = 1 + pressure(need: act.need, mem: mem, catalog: catalog)
        let jitter = Double.random(in: 0.8...1.2)
        return act.base * curve * press * bonus * novelty * jitter
    }

    static func eligible(_ act: LifeActivity, catalog: LifeCatalog, mem: LifeMemory, world: LifeWorld) -> Bool {
        if onCooldown(act, mem: mem, now: world.now), act.cooldown > 30 { return false }
        return act.preconditions.allSatisfy { eval($0, catalog: catalog, mem: mem, world: world) }
    }

    private static func onCooldown(_ act: LifeActivity, mem: LifeMemory, now: Date) -> Bool {
        guard act.cooldown > 0, let last = mem.lastEnded[act.id] else { return false }
        return now.timeIntervalSince1970 - last < act.cooldown
    }

    private static func apply(_ effects: [String: Any], mem: inout LifeMemory, at now: Date) {
        for (key, value) in effects {
            if key == "objects", let obj = value as? [String: Any] {
                applyObjects(obj, mem: &mem, at: now)
            } else if key == "on_exit" {
                continue
            } else if key == "flags", let flags = value as? [String] {
                if flags.contains("awake") {
                    mem.awake = true
                    if mem.bed == "occupied" { mem.bed = "unmade" }
                }
                if flags.contains("asleep") { mem.awake = false }
            } else if key == "plant_care", let n = asDouble(value) {
                mem.needs["plant_care"] = min(100, (mem.needs["plant_care"] ?? 0) + n)
                mem.plantWater = mem.needs["plant_care"] ?? mem.plantWater
            } else if let n = asDouble(value), mem.needs[key] != nil || [
                "energy", "focus_urge", "calm", "curiosity", "tidiness", "thirst", "social"
            ].contains(key) {
                mem.needs[key] = min(100, max(0, (mem.needs[key] ?? 50) + n))
            }
        }
    }

    private static func applyObjects(_ obj: [String: Any], mem: inout LifeMemory, at now: Date) {
        if let v = obj["curtains"] as? String { mem.curtains = v }
        if let v = obj["window_sash"] as? String { mem.windowSash = v }
        if let v = obj["bed"] as? String { mem.bed = v }
        if let v = obj["desk_lamp"] as? String { mem.deskLamp = v }
        if let v = obj["pendant"] as? String { mem.pendant = v }
        if let v = obj["monitor"] as? String { mem.monitor = v }
        if let v = obj["mug"] as? String {
            mem.mug = v
            if v == "steaming" { mem.lastEnded["make_tea"] = now.timeIntervalSince1970 }
        }
        if let v = obj["book"] as? String { mem.book = v }
        if let v = obj["headphones"] as? String { mem.headphones = v }
        if let n = asDouble(obj["plant_water_level"]) {
            mem.plantWater = n
            mem.needs["plant_care"] = n
        }
    }

    private static func eval(_ expr: String, catalog: LifeCatalog, mem: LifeMemory, world: LifeWorld) -> Bool {
        let e = expr.trimmingCharacters(in: .whitespaces)
        if e == "awake" { return mem.awake }
        if e == "asleep" { return !mem.awake }
        if e == "not occupancy.away" { return !world.occupancyAway }
        if e == "not occupied" { return mem.bed != "occupied" }
        if e == "not raining_hard" { return !world.raining }
        if e == "interrupt user_return" { return world.userReturned }
        if e == "focusSession just ended" { return world.focusJustEnded }
        if e == "focusSession.active" { return world.focusActive }
        if e == "click her" { return true }
        if e == "not poked in last 8s" {
            return world.now.timeIntervalSince1970 - mem.lastPoke > 8
        }
        if e == "poked within last 8s" {
            return world.now.timeIntervalSince1970 - mem.lastPoke <= 8
        }
        if e.contains(" or ") {
            return e.components(separatedBy: " or ").contains {
                eval($0.trimmingCharacters(in: CharacterSet(charactersIn: "() ")), catalog: catalog, mem: mem, world: world)
            }
        }
        if e.contains(" and ") {
            return e.components(separatedBy: " and ").allSatisfy {
                eval($0.trimmingCharacters(in: CharacterSet(charactersIn: "() ")), catalog: catalog, mem: mem, world: world)
            }
        }
        if e.hasPrefix("not ") { return !eval(String(e.dropFirst(4)), catalog: catalog, mem: mem, world: world) }

        if e.hasPrefix("hour in ") {
            let range = e.replacingOccurrences(of: "hour in ", with: "")
            let parts = range.split(separator: "-").compactMap { Double($0.trimmingCharacters(in: .whitespaces)) }
            guard parts.count == 2 else { return true }
            return hourIn(world.hour, parts[0], parts[1])
        }
        if e.hasPrefix("local_minutes >= wake_anchor") {
            return world.hour * 60 >= (catalog.wakeHour * 60 + mem.wakeJitter)
        }
        if e.hasPrefix("local_minutes >= bed_anchor") {
            return world.hour * 60 >= catalog.bedHour * 60
        }
        if e.contains("moonPhase near") {
            return world.moonPhase > 0.4 && world.moonPhase < 0.6
        }
        if e.hasPrefix("rng < ") {
            return Double.random(in: 0...1) < (Double(e.replacingOccurrences(of: "rng < ", with: "")) ?? 0)
        }

        let compares = ["<=", ">=", "!=", "==", "<", ">"]
        for op in compares {
            guard let range = e.range(of: " \(op) ") ?? e.range(of: op) else { continue }
            let left = e[..<range.lowerBound].trimmingCharacters(in: .whitespaces)
            let right = e[range.upperBound...].trimmingCharacters(in: .whitespaces)
            return compare(left, op, right, mem: mem, world: world)
        }
        return true
    }

    private static func hourIn(_ hour: Double, _ a: Double, _ b: Double) -> Bool {
        if a <= b { return hour >= a && hour < b }
        return hour >= a || hour < b
    }

    private static func compare(_ left: String, _ op: String, _ right: String, mem: LifeMemory, world: LifeWorld) -> Bool {
        if let lv = number(left, mem: mem, world: world), let rv = Double(right) ?? number(right, mem: mem, world: world) {
            switch op {
            case "<": return lv < rv
            case ">": return lv > rv
            case "<=": return lv <= rv
            case ">=": return lv >= rv
            case "==": return abs(lv - rv) < 0.0001
            case "!=": return abs(lv - rv) >= 0.0001
            default: return true
            }
        }
        let lv = object(left, mem: mem, world: world)
        let rv = right
        switch op {
        case "==": return lv == rv
        case "!=": return lv != rv
        default: return true
        }
    }

    private static func number(_ token: String, mem: LifeMemory, world: LifeWorld) -> Double? {
        if let n = Double(token) { return n }
        if let n = mem.needs[token] { return n }
        switch token {
        case "sun.elevation": return world.elevation
        case "hour": return world.hour
        case "unread": return Double(world.unread)
        case "user.idleSeconds": return world.idleSeconds
        case "weather.tempC", "tempC": return world.tempC
        case "weather.cloudCover": return world.cloudCover
        case "moonPhase": return world.moonPhase
        case "minutes_after_sunset": return world.minutesAfterSunset
        case "calendar.nextEventMinutes": return world.calendarMinutes.map(Double.init)
        case "plant_care": return mem.needs["plant_care"] ?? mem.plantWater
        case "social": return mem.needs["social"]
        case "energy": return mem.needs["energy"]
        case "curiosity": return mem.needs["curiosity"]
        case "thirst": return mem.needs["thirst"]
        case "tidiness": return mem.needs["tidiness"]
        default: return nil
        }
    }

    private static func object(_ token: String, mem: LifeMemory, world: LifeWorld) -> String {
        switch token {
        case "curtains": return mem.curtains
        case "window_sash": return mem.windowSash
        case "bed": return mem.bed
        case "desk_lamp": return mem.deskLamp
        case "pendant": return mem.pendant
        case "monitor": return mem.monitor
        case "weather.condition": return world.raining ? "rain" : "clear"
        case "user.appCategory": return world.appCategory
        default: return token
        }
    }

    private static func asDouble(_ value: Any?) -> Double? {
        if let n = value as? NSNumber { return n.doubleValue }
        if let d = value as? Double { return d }
        if let i = value as? Int { return Double(i) }
        return nil
    }
}
