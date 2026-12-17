import AppKit

final class RoomController {
    private let layout = RoomLayout.load()
    private let sprites = SpriteStore()
    let view: RoomView
    lazy var window = RoomWindow(content: view)

    var onClickSummon: (() -> Void)?
    var onClickChat: (() -> Void)?
    var onPokeTalk: (() -> Void)?
    var onClickFocus: (() -> Void)?
    var onClickDesk: (() -> Void)?
    var onClickBed: (() -> Void)?
    var onOpenCollection: (() -> Void)?
    var onOpenToday: (() -> Void)?
    var onOpenSkip: (() -> Void)?
    var onClickClock: (() -> Void)?
    var onClickNote: ((String?) -> Void)?
    var onLeftThroughDoor: (() -> Void)?
    var onEnteredRoom: (() -> Void)?
    var onMoved: (() -> Void)?
    var onToggleOverlay: (() -> Void)?
    var onToggleDiary: (() -> Void)?
    var whisper: ((String, @escaping (Result<String, Error>) -> Void) -> Void)?
    var pomodoroClock: (() -> (text: String, isBreak: Bool)?)?
    var now: () -> Date = { Date() }
    var coordinates: () -> (lat: Double, lon: Double) = { SunMoon.stanford }
    var raining: () -> Bool = { false }
    var warpSpeed: () -> Double = { 1 }
    var sense: () -> LifeWorld = { LifeWorld() }
    var activityLabel: String { memory.activityId ?? memory.spotId }

    private let catalog = LifeCatalog.load()
    private var memory: LifeMemory
    private var navQueue: [CGPoint] = []
    private var activityUntil = Date.distantPast
    private var activityStarted = Date.distantPast
    private var nextDecideAt = Date.distantPast
    private var lastWorldNow = Date()
    private var lastSave = Date.distantPast
    private var wasIdleLong = false
    private var wasFocus = false
    private var lastMusic = false
    private var pendingSpot: String?

    private var timer: Timer?
    private var walkFrame = 0
    private let defaultsKey = "mycoto.roomFrame"
    private var userOverrideUntil = Date.distantPast
    private var lastWorkCheck = Date.distantPast
    private var userIsWorking = false
    private var climbingOntoBed = false
    private var userLightsOverride: Bool?
    private var pokeUntil = Date.distantPast
    private var monologueKey = ""
    private var monologueHeld = ""

    var presence: RoomPresence { view.life.presence }

    init() {
        view = RoomView(layout: layout)
        memory = LifeMemory.load(catalog: catalog, world: LifeWorld())
        view.onDragWindow = { [weak self] screenPoint in
            self?.dragWindow(to: screenPoint)
        }
        view.onClickMycoto = { [weak self] in self?.poke() }
        view.onClickSummon = { [weak self] in self?.onClickSummon?() }
        view.onClickChat = { [weak self] in self?.onClickChat?() }
        view.onClickFocus = { [weak self] in self?.onClickFocus?() }
        view.onClickWaypoint = { [weak self] waypoint in
            self?.userGo(to: waypoint)
        }
        view.onClickSwitch = { [weak self] in self?.toggleLights() }
        view.onToggleOverlay = { [weak self] in self?.onToggleOverlay?() }
        view.onClickNotebook = { [weak self] in self?.onToggleDiary?() }
        view.onClickBookshelf = { [weak self] option in self?.openShelf(alsoProject: option) }
        view.onClickDesk = { [weak self] in self?.clickDesk() }
        view.onClickBed = { [weak self] in self?.clickBed() }
        view.onClickSkip = { [weak self] in self?.clickSkip() }
        view.onClickClock = { [weak self] in self?.onClickClock?() }
        view.onClickNote = { [weak self] id in self?.onClickNote?(id) }
        view.onTalkChoice = { [weak self] id in self?.handleTalkChoice(id) }
        VaultBrain.shared.onChange = { [weak self] in
            guard let self else { return }
            self.monologueKey = ""
            self.refreshMonologue(self.sensedWorld())
        }
        TalkEngine.shared.onChange = { [weak self] in
            guard let self else { return }
            self.monologueKey = ""
            self.refreshMonologue(self.sensedWorld())
        }
        view.onClickFloor = { [weak self] art in
            self?.walkTo(CGPoint(x: min(max(art.x, 80), RoomLayout.artWidth - 80), y: RoomLayout.floorY))
        }
        if !memory.awake {
            memory.activityId = "sleep"
            memory.spotId = "in_bed"
        } else if memory.activityId == "look_window" || memory.activityId == "look_moon", memory.curtains == "closed" {
            memory.activityId = nil
        }
        var life = RoomLife()
        if memory.awake {
            life.waypoint = .rug
            life.spotId = memory.spotId
            life.feet = catalog.spot(memory.spotId)?.feet ?? RoomWaypoint.rug.feet
            life.target = life.feet
            life.pose = .idle
            life.image = sprites.clip("idle_front") ?? sprites.frames[.front]?[1]
            life.usesUnitScale = sprites.hasAnim("idle_front")
            life.lightsOn = true
        } else {
            life.waypoint = .bed
            life.spotId = "in_bed"
            life.feet = RoomLayout.bedSleep
            life.target = life.feet
            life.pose = .sleep
            life.image = sprites.clip("sleep_bed") ?? sprites.reactions[.sleep]?[0]
            life.usesUnitScale = sprites.hasAnim("sleep_bed")
            life.emote = "zzz"
            life.lightsOn = false
            life.curtains = "closed"
        }
        life.animStandHeight = sprites.standHeight
        life.monitorOn = false
        life.drawCutoff = RoomLayout.inFrontCutoff
        life.visible = true
        life.presence = .home
        view.life = life
        view.latestThought = MycotoDiary.shared.latest
        MycotoDiary.shared.exportText()
        refreshMonologue(sensedWorld())
    }

    func start() {
        window.setFrame(savedFrame(), display: true)
        window.orderFrontRegardless()
        VaultBrain.shared.start()
        window.level = RoomChrome.windowLevel
        onMoved?()
        syncEnvironment()
        lastWorldNow = now()
        nextDecideAt = now().addingTimeInterval(2)
        timer = Timer.scheduledTimer(withTimeInterval: 1.0 / 8.0, repeats: true) { [weak self] _ in
            self?.tick()
        }
        RunLoop.main.add(timer!, forMode: .common)
    }

    func resetPosition() {
        guard let screen = NSScreen.main else { return }
        window.setFrame(RoomChrome.defaultFrame(on: screen), display: true)
        saveFrame()
        onMoved?()
    }

    func noteWorldActivity() {}

    /// Did it: a small happy hop. Checkpoint: a bigger one.
    func celebrate(big: Bool) {
        view.celebrateUntil = Date().addingTimeInterval(big ? 6 : 3)
        pokeUntil = Date().addingTimeInterval(big ? 2.4 : 1.2)
    }

    /// Work with me: she sits at her desk with her own hobby.
    func sitAtDesk() {
        forceActivity(catalog.activity("sketch") != nil ? "sketch" : "work_computer")
    }

    /// The wall strip shows this week's promises.
    func refreshWall() {
        view.wallNotes = HobbyLoop.shared.thisWeek.map { p in
            let hobby = HobbyLoop.shared.hobby(p.hobbyId)?.name ?? ""
            return WallNote(id: p.id, step: p.step, when: Self.shortWhen(p.date), tip: "\(p.step) · \(HobbyLoop.whenLabel(p.date)) · \(hobby)")
        }
    }

    static func shortWhen(_ date: Date) -> String {
        let cal = Calendar.current
        if HobbyLoop.isMissed(date) { return "late" }
        if cal.isDateInToday(date) {
            let h = cal.component(.hour, from: date)
            return "\(h % 12 == 0 ? 12 : h % 12)\(h < 12 ? "am" : "pm")"
        }
        if cal.isDateInTomorrow(date) { return "tmrw" }
        let f = DateFormatter()
        f.dateFormat = "EEE"
        return f.string(from: date).lowercased()
    }

    private func poke() {
        guard view.life.visible, view.life.presence != .away else { return }
        if view.life.pose == .sleep || onBed(view.life) {
            pinToMattress()
        }
        // Poke is life. She does not quiz from a click. Mail and chat are Alt-You.
        let world = sense()
        let id = world.now.timeIntervalSince1970 - memory.lastPoke <= 8 ? "poke_flustered" : "poke_happy"
        if let act = catalog.activity(id) {
            LifeEngine.applyStart(act, mem: &memory, at: world.now)
            LifeEngine.applyEnd(act, mem: &memory, at: world.now)
        }
        pokeUntil = Date().addingTimeInterval(0.8)
        if memory.awake, view.life.presence == .home {
            onPokeTalk?()
        }
    }

    private func pinToMattress() {
        var life = view.life
        life.waypoint = .bed
        life.feet = RoomLayout.bedSleep
        life.target = RoomLayout.bedSleep
        life.pose = .sleep
        climbingOntoBed = false
        view.life = life
    }

    func leaveThroughDoor() {
        cancelActivity(reason: "summon")
        var life = view.life
        life.presence = .leaving
        life.visible = true
        view.life = life
        go(to: .door)
    }

    func enterThroughDoor() {
        var life = view.life
        life.presence = .entering
        life.visible = true
        life.feet = RoomWaypoint.door.feet
        life.waypoint = .door
        view.life = life
        if view.isNight() {
            go(to: .bed)
        } else if Self.frontmostLooksLikeWork() {
            go(to: .desk)
        } else {
            go(to: .rug)
        }
    }

    func doorScreenOrigin() -> NSPoint {
        guard let door = layout.sprite("door_closed") else {
            return NSPoint(x: window.frame.maxX - 90, y: window.frame.minY)
        }
        let s = view.bounds.width / layout.canvas.width
        let local = NSPoint(x: (door.x + door.width * 0.45) * s, y: (door.y + door.height * 0.92) * s)
        let inWindow = view.convert(local, to: nil)
        var screen = window.convertToScreen(NSRect(origin: inWindow, size: .zero)).origin
        screen.x -= 72
        screen.y -= 8
        return screen
    }

    private func savedFrame() -> NSRect {
        if let raw = UserDefaults.standard.string(forKey: defaultsKey) {
            let rect = NSRectFromString(raw)
            if rect.width > 40, NSScreen.screens.contains(where: { $0.visibleFrame.intersects(rect) }) {
                var origin = rect.origin
                if abs(rect.height - RoomChrome.roomHeight) < 2 {
                    origin.y -= RoomChrome.statusHeight
                }
                return NSRect(origin: origin, size: NSSize(width: RoomChrome.width, height: RoomChrome.height))
            }
        }
        return RoomChrome.defaultFrame(on: NSScreen.main ?? NSScreen.screens[0])
    }

    private func saveFrame() {
        UserDefaults.standard.set(NSStringFromRect(window.frame), forKey: defaultsKey)
    }

    private func dragWindow(to screenPoint: NSPoint) {
        let origin = NSPoint(
            x: screenPoint.x - view.windowDragOffset.x,
            y: screenPoint.y - view.windowDragOffset.y
        )
        window.setFrameOrigin(clamped(origin))
        saveFrame()
        onMoved?()
    }

    private func clamped(_ origin: NSPoint) -> NSPoint {
        guard let area = (window.screen ?? NSScreen.main)?.visibleFrame else { return origin }
        return NSPoint(
            x: min(max(origin.x, area.minX), area.maxX - window.frame.width),
            y: min(max(origin.y, area.minY), area.maxY - window.frame.height)
        )
    }

    private func userGo(to waypoint: RoomWaypoint) {
        guard view.life.presence == .home || view.life.presence == .entering else { return }
        if view.life.pose == .sleep, waypoint == .bed {
            poke()
            return
        }
        if view.life.pose == .sleep, waypoint != .door {
            return
        }
        cancelActivity(reason: "user")
        userOverrideUntil = Date().addingTimeInterval(90)
        go(to: waypoint)
    }

    private func go(to waypoint: RoomWaypoint) {
        travel(to: spotId(for: waypoint))
    }

    /// Mattress only — sitting at the desk is also above the floor line.
    private func onBed(_ life: RoomLife) -> Bool {
        life.feet.x < 520 && life.feet.y < catalog.floorY - 25
    }

    private func seatedAtDesk(_ life: RoomLife) -> Bool {
        guard life.feet.y < catalog.floorY - 40, !onBed(life) else { return false }
        return life.spotId == "desk_chair" || (life.feet.x > 780 && life.feet.x < 1180)
    }

    private func syncPower() {
        var life = view.life
        let inRoom = life.visible && life.presence != .away
        let sleeping = !memory.awake || life.pose == .sleep
        if !inRoom || sleeping {
            life.lightsOn = false
            if sleeping { userLightsOverride = nil }
        } else if let forced = userLightsOverride {
            life.lightsOn = forced
        } else {
            life.lightsOn = memory.deskLamp == "on" || memory.pendant == "on" || memory.awake
        }
        life.monitorOn = inRoom && memory.monitor == "on"
        life.curtains = memory.curtains
        life.watering = memory.activityId == "water_plants"
        life.animStandHeight = sprites.standHeight
        view.life = life
    }

    private func toggleLights() {
        if view.life.pose == .sleep {
            userLightsOverride = true
            userOverrideUntil = Date().addingTimeInterval(60)
            go(to: .rug)
            return
        }
        let next = !view.life.lightsOn
        userLightsOverride = next
        var life = view.life
        life.lightsOn = next
        view.life = life
    }

    private func openShelf(alsoProject: Bool) {
        MycotoPaths.seedShelf()
        MycotoDiary.shared.exportText()
        if alsoProject {
            NSWorkspace.shared.open(MycotoPaths.shelf)
            if let project = MycotoPaths.projectRoot {
                NSWorkspace.shared.open(project)
            }
        } else {
            onOpenCollection?()
            TalkEngine.shared.startCollection()
        }
        userGo(to: .bookshelf)
    }

    private func clickDesk() {
        userGo(to: .desk)
            onOpenToday?()
    }

    private func clickBed() {
        if view.life.pose == .sleep || onBed(view.life) {
            poke()
            return
        }
        userGo(to: .bed)
    }

    private func handleTalkChoice(_ id: String) {
        TalkEngine.shared.answer(id)
    }

    func applyTalkAction(_ action: TalkAction) {
        switch action {
        case .company:
            forceActivity("keep_company")
        case .rest:
            forceActivity("go_to_bed")
        case .chat:
            onClickChat?()
        case .openToday:
            onOpenToday?()
        case .openCollection:
            onOpenCollection?()
        case .restart:
            let hobby = SkipBoard.shared.notice?.restartHobbyId.flatMap { HobbyBook.shared.byId($0) }
                ?? HobbyBook.shared.stale()
            HobbyBook.shared.restart(hobby)
        case .openSkip:
            onOpenSkip?()
        case .trackNext:
            onClickChat?()
        case .keepLetter, .dismiss:
            break
        }
    }

    private func clickSkip() {
        SkipBoard.shared.refresh(world: sensedWorld())
        if let line = SkipBoard.shared.talkLine() {
            TalkEngine.shared.startSkip(line)
        } else {
            onClickChat?()
        }
    }

    private func forceActivity(_ id: String) {
        guard let act = catalog.activity(id) else { return }
        cancelActivity(reason: "user")
        userOverrideUntil = Date().addingTimeInterval(90)
        beginActivity(act, world: sensedWorld())
    }

    private func walkTo(_ feet: CGPoint) {
        userOverrideUntil = Date().addingTimeInterval(40)
        if view.life.pose == .sleep { memory.awake = true }
        var life = view.life
        let dest = CGPoint(
            x: min(max(feet.x, catalog.floorX.lowerBound), catalog.floorX.upperBound),
            y: catalog.floorY
        )
        follow(dismountSteps(from: life) + [dest], life: &life)
        pendingSpot = nil
        climbingOntoBed = false
        view.life = life
    }

    private func tick() {
        if window.level != RoomChrome.windowLevel {
            window.level = RoomChrome.windowLevel
        }
        ignoreClicksThroughEmptyPixels()
        syncEnvironment()
        let world = sensedWorld()
        tickNeeds(world)
        syncPower()
        refreshMonologue(world)
        if Date() < pokeUntil, view.life.visible {
            var life = view.life
            if life.pose == .sleep {
                life.feet = RoomLayout.bedSleep
                life.target = RoomLayout.bedSleep
            }
            applyPose(&life, "wave")
            if life.image == nil {
                let i = Int(Date().timeIntervalSinceReferenceDate / 0.22) % 3
                life.image = sprites.reactions[.click]?[i]
            }
            view.life = life
            if let clock = pomodoroClock?() {
                view.pomodoroText = clock.text
                view.pomodoroIsBreak = clock.isBreak
            }
            return
        }
        if let clock = pomodoroClock?() {
            view.pomodoroText = clock.text
            view.pomodoroIsBreak = clock.isBreak
        } else {
            view.pomodoroText = nil
        }

        var life = view.life
        if life.presence == .away {
            life.visible = false
            view.life = life
            return
        }

        if !memory.awake, life.pose == .sleep, onBed(life) {
            life.feet = RoomLayout.bedSleep
            life.target = RoomLayout.bedSleep
            life.waypoint = .bed
            life.spotId = "in_bed"
            life.drawCutoff = RoomLayout.inFrontCutoff
            applyPose(&life, "sleep_bed")
            view.life = life
            if shouldDecide(world) { decide(world: world) }
            return
        }

        redirectAirTravel(&life)
        let dx = life.target.x - life.feet.x
        let dy = life.target.y - life.feet.y
        let distance = hypot(dx, dy)

        if life.pose == .walk || distance > 8 {
            life.pose = .walk
            life.drawCutoff = RoomLayout.inFrontCutoff
            if abs(dx) > 4 { life.direction = dx > 0 ? .right : .left }
            else { life.direction = dy < 0 ? .back : .front }
            let warp = max(1, warpSpeed())
            var step = catalog.walkSpeed / 8 * CGFloat(min(warp, 8))
            if (memory.needs["energy"] ?? 80) < 35 { step *= 0.7 }
            step = min(max(step, 10), 220)
            if distance <= step {
                life.feet = life.target
                arrive(&life)
            } else {
                life.feet.x += dx / distance * step
                life.feet.y += dy / distance * step
                walkFrame = (walkFrame + 1) % 4
                let index = [0, 1, 2, 1][walkFrame]
                life.usesUnitScale = false
                life.emote = nil
                life.image = sprites.frames[life.direction]?[index]
                life.frameIndex = index
            }
            view.life = life
            return
        }

        refreshWorkFlag()
        if memory.activityId != nil, world.now >= activityUntil {
            finishActivity(world: world)
            decide(world: world)
            return
        }
        if shouldDecide(world), Date() >= userOverrideUntil, life.presence == .home {
            decide(world: world)
            return
        }

        let anim = catalog.activity(memory.activityId ?? "")?.loop
        applyPose(&life, anim)
        view.life = life
    }

    private func arrive(_ life: inout RoomLife) {
        life.drawCutoff = RoomLayout.inFrontCutoff
        if !navQueue.isEmpty {
            life.target = navQueue.removeFirst()
            life.pose = .walk
            return
        }
        climbingOntoBed = false
        if let pending = pendingSpot {
            life.spotId = pending
        }
        if life.presence == .leaving, life.waypoint == .door {
            life.visible = false
            life.presence = .away
            life.pose = .idle
            onLeftThroughDoor?()
            return
        }
        if life.presence == .entering {
            life.presence = .home
            onEnteredRoom?()
        }
        settle(life: &life)
    }

    private func syncEnvironment() {
        let date = now()
        let coord = coordinates()
        let sun = SunMoon.snapshot(at: date, latitude: coord.lat, longitude: coord.lon)
        view.worldNow = date
        view.sunElevation = sun.elevation
        view.sunAzimuth = sun.azimuth
        // Sunset window only within the last hour of daylight: will the sun be down an hour from now?
        let inAnHour = SunMoon.snapshot(at: date.addingTimeInterval(3600), latitude: coord.lat, longitude: coord.lon)
        view.sunsetSoon = sun.azimuth >= 180 && inAnHour.elevation < -0.833
        view.moonPhase = sun.moonPhase
        view.raining = raining()
    }

    private func sensedWorld() -> LifeWorld {
        var world = sense()
        if wasIdleLong, world.idleSeconds < 30 { world.userReturned = true }
        if wasFocus, !world.focusActive { world.focusJustEnded = true }
        wasIdleLong = world.idleSeconds >= 900
        wasFocus = world.focusActive
        return world
    }

    private func refreshMonologue(_ world: LifeWorld) {
        let canTalk = memory.awake && !MycotoMonologue.isResting(life: view.life, memory: memory)
        VaultBrain.shared.consider(awake: canTalk)
        TalkEngine.shared.consider()
        // One signal, one place: "!" over her for conversations, the mailbox for reminders.
        view.mailBadge = Mailbox.shared.hasUnread
        view.alert = LoopTalk.shared.hasSignal && !TalkEngine.shared.isAsking && view.life.presence == .home
        view.sessionRunning = LoopTalk.shared.sessionRunning
        view.talking = TalkEngine.shared.statusOverride != nil
        if let line = TalkEngine.shared.statusOverride {
            view.statusLine = line
            view.talkChoices = TalkEngine.shared.talkChoices
            view.talkStyle = TalkEngine.shared.style
            return
        }
        view.talkChoices = []
        view.talkStyle = .normal
        if canTalk, VaultBrain.shared.phase == .scanning, let scanning = VaultBrain.shared.statusOverride {
            view.statusLine = scanning
            return
        }
        let life = view.life
        let poking = Date() < pokeUntil
        let key: String
        if life.presence != .home {
            key = "away"
        } else if poking {
            key = "poke"
        } else if MycotoMonologue.isResting(life: life, memory: memory) {
            key = memory.activityId == "nap" ? "nap" : "sleep"
        } else if life.pose == .walk {
            key = "walk.\(pendingSpot ?? life.spotId)"
        } else if let id = memory.activityId ?? life.activityId {
            key = id
        } else {
            key = life.spotId
        }
        let rotate = Int(world.now.timeIntervalSince1970 / 28)
        let full = "\(key).\(rotate)"
        if full != monologueKey || monologueHeld.isEmpty {
            monologueKey = full
            monologueHeld = MycotoMonologue.line(
                life: life,
                memory: memory,
                world: world,
                catalog: catalog,
                pendingSpot: pendingSpot,
                poking: poking,
                rotate: rotate
            )
        }
        view.statusLine = monologueHeld
    }

    private func tickNeeds(_ world: LifeWorld) {
        memory.rollSeedIfNeeded(catalog: catalog, world: world)
        let dt = max(0, world.now.timeIntervalSince(lastWorldNow))
        lastWorldNow = world.now
        let idle = world.idleSeconds > 60 && memory.activityId != "work_computer"
        HobbyBook.shared.tick(app: world.frontApp, category: world.appCategory)
        // Conversations now only come through her "!" (LoopTalk). No unprompted pop-ups or letters.
        LifeEngine.decay(&memory, catalog: catalog, world: world, dt: min(dt, 120), idle: idle)
        if world.now.timeIntervalSince(lastSave) > 5 {
            memory.save()
            lastSave = world.now
        }
    }

    private func shouldDecide(_ world: LifeWorld) -> Bool {
        if view.life.presence != .home { return false }
        if Date() < userOverrideUntil { return false }
        if world.userReturned || world.focusJustEnded { return true }
        if lastMusic != world.musicPlaying { lastMusic = world.musicPlaying; if world.musicPlaying { return true } }
        if world.calendarMinutes != nil, world.calendarMinutes! <= 10, memory.activityId != "calendar_nudge" { return true }
        if memory.awake, world.hour >= catalog.mustSleepBy, memory.activityId != "go_to_bed" { return true }
        if !memory.awake, world.hour * 60 >= catalog.wakeHour * 60 + memory.wakeJitter, memory.activityId != "wake_up" { return true }
        return world.now >= nextDecideAt && memory.activityId == nil
    }

    private func decide(world: LifeWorld) {
        var forced: String?
        if world.userReturned { forced = "wave" }
        else if world.focusJustEnded { forced = "stretch_after_focus" }
        else if world.calendarMinutes != nil, world.calendarMinutes! <= 10 { forced = "calendar_nudge" }
        if let current = memory.activityId, let act = catalog.activity(current) {
            if forced == nil, world.now < activityUntil { return }
            if forced != nil, !act.interruptible, act.id != "sleep" { return }
            finishActivity(world: world)
        }
        guard let next = LifeEngine.pick(catalog: catalog, mem: memory, world: world, forced: forced) else {
            nextDecideAt = world.now.addingTimeInterval(Double.random(in: catalog.decision))
            return
        }
        beginActivity(next, world: world)
    }

    private func beginActivity(_ act: LifeActivity, world: LifeWorld) {
        memory.activityId = act.id
        LifeEngine.applyStart(act, mem: &memory, at: world.now)
        activityUntil = world.now.addingTimeInterval(LifeEngine.duration(act, world: world, mem: memory, catalog: catalog))
        activityStarted = world.now
        nextDecideAt = activityUntil.addingTimeInterval(1)
        var life = view.life
        life.activityId = act.id
        view.life = life
        travel(to: act.spot)
        maybeWriteDiary(for: act.id, world: world)
    }

    private func maybeWriteDiary(for activity: String, world: LifeWorld) {
        guard warpSpeed() <= 1 else { return }
        let kind: String
        switch activity {
        case "journal": kind = "journal"
        case "work_computer": kind = "laptop"
        case "sketch": kind = "sketch"
        case "sit_think": kind = "think"
        default: return
        }
        let diary = MycotoDiary.shared
        guard diary.shouldWrite(kind: kind, chatty: memory.chatty, now: world.now) else { return }
        guard let whisper else { return }
        let prompt = diary.prompt(kind: kind, world: world, memory: memory)
        whisper(prompt) { [weak self] result in
            guard let self, case .success(let raw) = result,
                  let entry = diary.ingest(raw, kind: kind) else { return }
            self.view.latestThought = entry.text
            self.monologueKey = ""
            self.refreshMonologue(self.sense())
        }
    }

    private func finishActivity(world: LifeWorld) {
        let finished = memory.activityId
        if let act = catalog.activity(finished ?? "") {
            LifeEngine.applyEnd(act, mem: &memory, at: world.now)
        }
        var life = view.life
        life.activityId = nil
        view.life = life
        if let finished {
            let matches = HobbyBook.shared.hobbies.filter { ShirleyDay.activity(for: $0, hour: world.hour) == finished }
            let stale = HobbyBook.shared.stale()
            if let hobby = matches.first(where: { $0.id == stale?.id }) ?? matches.randomElement() {
                MycotoMind.shared.practice(hobby)
            }
            KeepsakeBook.shared.collect(activity: finished, world: world)
        }
        memory.save()
    }

    private func cancelActivity(reason: String) {
        let world = sense()
        if let act = catalog.activity(memory.activityId ?? "") {
            if !act.interruptible, reason != "summon" { return }
            LifeEngine.applyEnd(act, mem: &memory, at: world.now)
        }
        navQueue = []
        var life = view.life
        life.activityId = nil
        view.life = life
    }

    private func travel(to spotId: String) {
        if spotId == "current" || spotId == "current_or_front" {
            var life = view.life
            settle(life: &life)
            view.life = life
            return
        }
        var life = view.life
        if let waypoint = waypoint(for: spotId) { life.waypoint = waypoint }
        let steps = pathTo(spotId, from: life)
        life.pose = .walk
        life.pauseUntil = .distantPast
        life.drawCutoff = RoomLayout.inFrontCutoff
        if steps.isEmpty {
            life.spotId = spotId
            settle(life: &life)
            view.life = life
            return
        }
        follow(steps, life: &life)
        if spotId == "in_bed" || spotId == "bed_sitting" { climbingOntoBed = true }
        pendingSpot = spotId
        view.life = life
    }

    /// Get off furniture first, walk the floor, then sit or climb. Never lerp through the air.
    private func pathTo(_ dest: String, from life: RoomLife) -> [CGPoint] {
        if dest == "desk_chair", seatedAtDesk(life) { return [] }
        if dest == "in_bed", onBed(life) { return [] }

        var steps: [CGPoint] = []
        let stayingOnBed = dest == "in_bed" || dest == "bed_sitting"
        if !stayingOnBed {
            steps.append(contentsOf: dismountSteps(from: life))
        }

        if dest == "desk_chair" {
            let chair = catalog.spot("desk_chair")?.feet ?? RoomWaypoint.desk.feet
            steps.append(CGPoint(x: chair.x, y: catalog.floorY))
            steps.append(chair)
            return collapsed(steps, from: life.feet)
        }
        if dest == "in_bed" {
            steps.append(catalog.spot("bed_side")?.feet ?? RoomWaypoint.bed.feet)
            steps.append(RoomLayout.bedSleep)
            return collapsed(steps, from: life.feet)
        }
        if dest == "bed_sitting" {
            steps.append(catalog.spot("bed_side")?.feet ?? RoomWaypoint.bed.feet)
            steps.append(catalog.spot("bed_sitting")?.feet ?? CGPoint(x: 250, y: 640))
            return collapsed(steps, from: life.feet)
        }
        if dest == "rug_sitting" || dest == "rug_center" {
            steps.append(catalog.spot("rug_center")?.feet ?? RoomWaypoint.rug.feet)
            return collapsed(steps, from: life.feet)
        }
        if let spot = catalog.spot(dest) {
            let standY = spot.id == "rug_center" ? catalog.rugY : catalog.floorY
            if spot.pose == "stand" {
                steps.append(CGPoint(x: spot.feet.x, y: standY))
            } else {
                steps.append(CGPoint(x: spot.feet.x, y: catalog.floorY))
                steps.append(spot.feet)
            }
        }
        return collapsed(steps, from: life.feet)
    }

    private func dismountSteps(from life: RoomLife) -> [CGPoint] {
        if seatedAtDesk(life) {
            let chair = catalog.spot("desk_chair")?.feet ?? RoomWaypoint.desk.feet
            return [CGPoint(x: chair.x, y: catalog.floorY)]
        }
        if onBed(life) {
            let side = catalog.spot("bed_side")?.feet
                ?? CGPoint(x: RoomLayout.bedSleep.x, y: catalog.floorY)
            var steps: [CGPoint] = []
            if abs(life.feet.x - side.x) > 16 {
                steps.append(CGPoint(x: side.x, y: life.feet.y))
            }
            steps.append(side)
            return steps
        }
        if life.feet.y < catalog.floorY - 25 {
            return [CGPoint(x: life.feet.x, y: catalog.floorY)]
        }
        return []
    }

    private func follow(_ steps: [CGPoint], life: inout RoomLife) {
        let path = collapsed(steps, from: life.feet)
        life.pose = .walk
        life.pauseUntil = .distantPast
        life.drawCutoff = RoomLayout.inFrontCutoff
        guard let first = path.first else {
            navQueue = []
            return
        }
        life.target = first
        navQueue = Array(path.dropFirst())
    }

    private func collapsed(_ points: [CGPoint], from start: CGPoint) -> [CGPoint] {
        var out: [CGPoint] = []
        var prev = start
        for point in points {
            if hypot(point.x - prev.x, point.y - prev.y) < 8 { continue }
            out.append(point)
            prev = point
        }
        return out
    }

    /// If a leftover target would cut through the air, drop to the floor first.
    private func redirectAirTravel(_ life: inout RoomLife) {
        let elevated = life.feet.y < catalog.floorY - 25
        let targetOnFloor = life.target.y >= catalog.floorY - 20
        let sideways = abs(life.target.x - life.feet.x) > 16
        guard elevated, targetOnFloor, sideways else { return }
        navQueue.insert(life.target, at: 0)
        life.target = CGPoint(x: life.feet.x, y: catalog.floorY)
    }

    private func spotId(for waypoint: RoomWaypoint) -> String {
        switch waypoint {
        case .bed: return "in_bed"
        case .desk: return "desk_chair"
        case .plant: return "plant"
        case .bookshelf: return "bookshelf"
        case .door: return "door"
        case .rug: return "rug_center"
        }
    }

    private func waypoint(for spotId: String) -> RoomWaypoint? {
        switch spotId {
        case "in_bed", "bed_sitting", "bed_side": return .bed
        case "desk_chair", "mug", "lamp_reach": return .desk
        case "plant", "window": return .plant
        case "bookshelf": return .bookshelf
        case "door": return .door
        case "rug_center", "rug_sitting": return .rug
        default: return nil
        }
    }

    private func settle(life: inout RoomLife) {
        if let pending = pendingSpot {
            life.spotId = pending
            memory.spotId = pending
            pendingSpot = nil
        }
        let spot = catalog.spot(life.spotId)
        life.drawCutoff = RoomLayout.inFrontCutoff
        if let facing = spot?.facing { life.direction = facing }
        if life.spotId == "in_bed", onBed(life) || hypot(life.feet.x - RoomLayout.bedSleep.x, life.feet.y - RoomLayout.bedSleep.y) < 16 {
            life.feet = RoomLayout.bedSleep
            life.target = RoomLayout.bedSleep
            life.waypoint = .bed
            life.spotId = "in_bed"
            let id = memory.activityId ?? ""
            if id == "wake_up" || id == "night_look" {
                life.pose = .idle
                applyPose(&life, catalog.activity(id)?.loop ?? "idle_front")
                return
            }
            life.pose = .sleep
            applyPose(&life, catalog.activity(id)?.loop ?? "sleep_bed")
            if id == "go_to_bed" { memory.awake = false }
            return
        }
        if life.spotId == "desk_chair" {
            life.pose = .work
            life.waypoint = .desk
            life.direction = .back
            applyPose(&life, catalog.activity(memory.activityId ?? "")?.loop ?? "type_back")
            return
        }
        if life.spotId == "window" {
            life.pose = .look
            life.waypoint = .plant
            applyPose(&life, catalog.activity(memory.activityId ?? "")?.loop ?? "window_gaze")
            return
        }
        life.pose = .idle
        applyPose(&life, catalog.activity(memory.activityId ?? "")?.loop)
    }

    private func applyPose(_ life: inout RoomLife, _ name: String?) {
        life.animStandHeight = sprites.standHeight
        if sprites.hasAnim(name) {
            life.usesUnitScale = true
            life.emote = SpriteStore.emote(for: name)
            life.image = sprites.clip(name, started: activityStarted)
            return
        }
        life.usesUnitScale = false
        life.emote = SpriteStore.emote(for: name)
        life.image = poseImage(name, life: life)
    }

    private func poseImage(_ name: String?, life: RoomLife) -> NSImage? {
        let i = Int(Date().timeIntervalSinceReferenceDate / 0.4) % 3
        switch name {
        case "type_back", "sketch", "journal", "doze_desk":
            return sprites.frames[.back]?[1]
        case "tidy", "water_plant", "make_bed", "read_stand":
            return sprites.reactions[.work]?[i]
        case "sleep_bed", "sleep_turn", "get_in_bed", "read_bed":
            return onBed(life) ? sprites.reactions[.sleep]?[i] : sprites.frames[.front]?[1]
        case "stretch", "happy", "wave":
            return sprites.reactions[.click]?[i]
        case "flustered", "notify", "check_mail":
            return sprites.reactions[.notify]?[i]
        case "think", "music", "tea":
            return sprites.reactions[.focus]?[i]
        case "window_gaze", "idle_back", "curtains":
            return sprites.frames[.back]?[1]
        case "idle_side":
            return sprites.frames[life.direction == .left ? .left : .right]?[1]
        case "idle_front", "sit_down", "stand_up", "sit_rug":
            return sprites.frames[.front]?[1]
        default:
            if life.pose == .sleep { return sprites.reactions[.sleep]?[i] }
            if life.pose == .work || life.spotId == "desk_chair" { return sprites.frames[.back]?[1] }
            let blink = Int(Date().timeIntervalSinceReferenceDate / 1.4) % 8 == 0 ? 0 : 1
            return sprites.frames[.front]?[blink]
        }
    }

    private func refreshWorkFlag() {
        guard Date().timeIntervalSince(lastWorkCheck) > 4 else { return }
        lastWorkCheck = Date()
        userIsWorking = Self.frontmostLooksLikeWork()
    }

    static func frontmostLooksLikeWork() -> Bool {
        guard let app = NSWorkspace.shared.frontmostApplication else { return false }
        let bundle = (app.bundleIdentifier ?? "").lowercased()
        let name = (app.localizedName ?? "").lowercased()
        let keys = [
            "cursor", "vscode", "visual studio code", "xcode", "terminal", "iterm",
            "warp", "obsidian", "jetbrains", "intellij", "webstorm", "goland",
            "figma", "notion", "linear", "sublime", "zed"
        ]
        return keys.contains { bundle.contains($0) || name.contains($0) }
    }

    static func morning() -> Date {
        var comps = Calendar.current.dateComponents([.year, .month, .day], from: Date())
        comps.hour = 7
        comps.minute = 0
        let today = Calendar.current.date(from: comps) ?? Date()
        if Date() < today { return today }
        return Calendar.current.date(byAdding: .day, value: 1, to: today) ?? today.addingTimeInterval(8 * 3600)
    }

    private func ignoreClicksThroughEmptyPixels() {
        guard NSEvent.pressedMouseButtons == 0 else {
            window.ignoresMouseEvents = false
            return
        }
        let mouse = NSEvent.mouseLocation
        let local = window.convertPoint(fromScreen: mouse)
        let inView = view.convert(local, from: nil)
        window.ignoresMouseEvents = !view.bounds.contains(inView) || !view.opaqueAt(inView)
    }
}
