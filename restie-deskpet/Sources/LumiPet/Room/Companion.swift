import AppKit

/// Wires the room (behind windows) to the floating pet (in front of windows).
final class Companion: NSObject {
    let pet: PetController
    let room: RoomController
    private let hotkey = SummonHotkey()
    private let contextFeed = ContextFeed()
    private let overlay = ContextOverlay()
    private let diary = DiaryPanel()
    private let todayPanel = RoomPanel()
    private let collectionPanel = RoomPanel()
    private let guessPanel = RoomPanel()
    private let skipPanel = RoomPanel()
    private let survey = SurveyPanel()
    private let panels = LoopPanels()
    private var loopTimer: Timer?
    private let clock = WorldClock()
    private var autoHomeTimer: Timer?
    private var pendingAfterSummon: (() -> Void)?
    var isOverlayVisible: Bool { overlay.isVisible }
    var onMenuNeedsUpdate: (() -> Void)?
    /// Come home on her own after this long with no click/drag/chat.
    static let lonelyAfter: TimeInterval = 3 * 60

    var isOutFront: Bool { pet.window.isVisible }

    init(pet: PetController, room: RoomController) {
        self.pet = pet
        self.room = room
        super.init()
        room.onClickSummon = { [weak self] in self?.summon() }
        // Five objects, one job each: Mycoto talk, clock do, desk plan, shelf remember, mailbox remind.
        room.onClickChat = { LoopTalk.shared.tapMailbox() }
        room.onPokeTalk = { LoopTalk.shared.tapMycoto() }
        room.onClickFocus = { LoopTalk.shared.startWork() }
        room.onClickClock = { LoopTalk.shared.startWork() }
        room.onClickNote = { [weak self] id in
            if let id { LoopTalk.shared.tapNote(id) } else { self?.panels.showBoard() }
        }
        room.onOpenToday = { [weak self] in self?.panels.showBoard() }
        room.onOpenCollection = { [weak self] in self?.panels.showShelf() }
        room.onOpenSkip = { [weak self] in self?.showSkip() }
        TalkEngine.shared.onAction = { [weak self] action in
            if action == .chat { self?.openChat(); return }
            if case .trackNext(let id) = action {
                guard let self else { return }
                self.pet.chatAnchor = self.isOutFront ? nil : self.room.window
                self.pet.openChatLane(.track, nextHobbyId: id)
                return
            }
            self?.room.applyTalkAction(action)
        }
        TalkEngine.shared.onAssumption = { [weak self] claim in
            guard let self else { return }
            self.guessPanel.show(
                title: "Mycoto's guess",
                hint: "a draft about why you are stuck. correct it.",
                body: claim,
                relativeTo: self.room.window
            )
        }
        TalkEngine.shared.whisper = { [weak self] prompt, done in
            guard let self, self.pet.canWhisper else { return }
            self.pet.whisper(prompt, completion: done)
        }
        room.pomodoroClock = { [weak self] in
            if let s = LoopTalk.shared.session { return (s.clock, s.pausedLeft != nil) }
            return self?.pet.pomodoroClock()
        }
        room.onLeftThroughDoor = { [weak self] in self?.presentPetFromDoor() }
        room.onEnteredRoom = { [weak self] in self?.pet.hideFront() }
        pet.onReachedHome = { [weak self] in self?.receiveHome() }
        pet.onUsed = { [weak self] in self?.room.noteWorldActivity() }
        room.onToggleOverlay = { [weak self] in self?.toggleOverlay() }
        room.onToggleDiary = { [weak self] in self?.toggleDiary() }
        room.whisper = { [weak self] prompt, done in
            guard let self, self.pet.canWhisper else { return }
            self.pet.whisper(prompt, completion: done)
        }
        room.onMoved = { [weak self] in
            guard let self else { return }
            self.overlay.reposition(relativeTo: self.room.window)
            self.diary.reposition(relativeTo: self.room.window)
            self.todayPanel.reposition(relativeTo: self.room.window)
            self.collectionPanel.reposition(relativeTo: self.room.window)
            self.guessPanel.reposition(relativeTo: self.room.window)
            self.skipPanel.reposition(relativeTo: self.room.window)
            self.panels.reposition()
        }
        contextFeed.focusSession = { [weak self] in
            if let s = LoopTalk.shared.session { return (true, s.endsAt) }
            return (self?.pet.isFocusing ?? false, self?.pet.focusEndsAt)
        }
        contextFeed.unread = { [weak self] in self?.pet.unreadCount ?? 0 }
        contextFeed.onUpdate = { [weak self] text in
            self?.overlay.setText(text)
        }
        contextFeed.now = { [weak self] in self?.clock.now() ?? Date() }
        contextFeed.warpLabel = { [weak self] in
            guard let self else { return "1×" }
            return self.clock.speed == 1 ? "1×" : String(format: "%.0f×", self.clock.speed)
        }
        room.now = { [weak self] in self?.clock.now() ?? Date() }
        room.coordinates = { [weak self] in
            (self?.contextFeed.latitude ?? SunMoon.stanford.lat, self?.contextFeed.longitude ?? SunMoon.stanford.lon)
        }
        room.raining = { [weak self] in self?.contextFeed.weatherCondition == "rain" }
        room.warpSpeed = { [weak self] in self?.clock.speed ?? 1 }
        room.sense = { [weak self] in
            guard let self else { return LifeWorld() }
            return self.contextFeed.lifeWorld(now: self.clock.now(), occupancyAway: self.room.presence == .away)
        }
        contextFeed.activityLabel = { [weak self] in self?.room.activityLabel ?? "—" }
        overlay.onSpeed = { [weak self] speed in self?.setWarp(speed) }
        overlay.onJumpHour = { [weak self] hour in
            self?.clock.jumpToHour(hour)
            self?.contextFeed.publish()
        }
        overlay.onResetNow = { [weak self] in
            self?.clock.resetToNow()
            self?.contextFeed.setPublishInterval(15)
            self?.contextFeed.publish()
        }
    }

    private func setWarp(_ speed: Double) {
        clock.setSpeed(speed)
        contextFeed.setPublishInterval(speed > 1 ? 0.5 : 15)
        contextFeed.publish()
    }

    func start() {
        pet.start(showWindow: false)
        room.start()
        hotkey.onPressed = { [weak self] in self?.toggleSummon() }
        hotkey.register()
        HobbyBook.shared.seedFromVault()
        KeepBook.shared.seedFromVault()
        wireLoop()
        if !HobbyLoop.shared.onboarded {
            // Onboarding is a conversation that ends in a paw promise. It replaces the old survey.
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in
                self?.startScripted { $0.beginOnboarding() }
            }
        }
        contextFeed.start()
        overlay.followFlag(relativeTo: room.window)
        autoHomeTimer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
            self?.considerGoingHome()
        }
        RunLoop.main.add(autoHomeTimer!, forMode: .common)
    }

    private func wireLoop() {
        panels.room = room.window
        let loop = LoopTalk.shared
        loop.world = { [weak self] in self?.room.sense() ?? LifeWorld() }
        loop.openChat = { [weak self] _ in self?.openChat() }
        loop.startNewHobby = { [weak self] in self?.startScripted { $0.beginOnboarding() } }
        loop.planNextStep = { [weak self] id in self?.startScripted { $0.beginPlan(id) } }
        loop.askTime = { [weak self] id in self?.startScripted { $0.beginTime(id) } }
        loop.askOwnStep = { [weak self] id in self?.startScripted { $0.beginOwnStep(id) } }
        loop.openCorkboard = { [weak self] in self?.panels.showBoard() }
        loop.openKeepsakes = { [weak self] filter, hobbyId in self?.panels.showShelf(filter: filter, addFor: hobbyId) }
        loop.celebrate = { [weak self] big in self?.room.celebrate(big: big) }
        loop.sitAtDesk = { [weak self] in self?.room.sitAtDesk() }
        loop.showMailbox = { [weak self] in self?.panels.showMail() }
        pet.hobbyChat.askCalendar = { [weak self] in self?.pet.requestCalendarAccess() }
        pet.hobbyChat.onCommitted = { [weak self] in
            self?.room.refreshWall()
            self?.room.celebrate(big: false)
        }
        Mailbox.requestBannerPermission()
        NotificationCenter.default.addObserver(forName: HobbyLoop.changed, object: nil, queue: .main) { [weak self] _ in
            self?.room.refreshWall()
            LoopTalk.shared.refreshSignal()
            // Promises live in Obsidian too (Tasks/Promises.md) so the Obsidian Mycoto shows them.
            PromiseNotes.sync()
        }
        PromiseNotes.sync()
        room.refreshWall()
        LoopTalk.shared.refreshSignal()
        DebugSnapshot.runIfRequested(room: room, panels: panels, pet: pet) { [weak self] start in self?.startScripted(start) }
        loopTimer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
            LoopTalk.shared.checkReminders()
            PromiseNotes.sync()
            LoopTalk.shared.refreshSignal()
            self?.room.refreshWall()
        }
        RunLoop.main.add(loopTimer!, forMode: .common)
    }

    /// Opens chat into a chip-first conversation (onboarding, + new hobby, next step, new time).
    func startScripted(_ start: @escaping (HobbyChat) -> Void) {
        pet.chatAnchor = isOutFront ? nil : room.window
        pet.openScripted(start)
    }

    func toggleSummon() {
        if isOutFront { sendHome() } else { summon() }
    }

    func summon() {
        guard !isOutFront else { return }
        if room.presence == .leaving { return }
        room.leaveThroughDoor()
    }

    func sendHome() {
        guard isOutFront else { return }
        if pet.isChatting { pet.closeChatIfOpen() }
        pet.beginWalkHome(to: room.doorScreenOrigin())
    }

    func applyOutFront(_ work: @escaping () -> Void) {
        if isOutFront {
            work()
            return
        }
        pendingAfterSummon = work
        summon()
    }

    func openChat() {
        pet.chatAnchor = isOutFront ? nil : room.window
        pet.openChat()
    }

    func openMail() {
        if TalkEngine.shared.presentLetterIfUnread() { return }
        if SkipBoard.shared.hasUnread {
            showSkip()
            if let line = SkipBoard.shared.talkLine() { TalkEngine.shared.startSkip(line) }
            return
        }
        openChat()
    }

    func showSkip() {
        skipPanel.show(
            title: "Skip this",
            hint: "she won't tell you to work. she'll tell you what can wait today.",
            body: SkipBoard.shared.body(),
            relativeTo: room.window
        )
    }

    /// Menu "Today" → the corkboard (plan and track).
    func showToday() {
        panels.showBoard()
    }

    /// Menu "Shelf" → keepsakes.
    func showCollection() {
        panels.showShelf()
    }

    private func todayBody() -> String {
        var parts: [String] = []
        let list = SkipBoard.shared.candidates(now: Date())
        if list.isEmpty {
            parts.append("No open tasks in Obsidian right now. Add one below; it goes in Tasks/Task Inbox.")
        } else {
            parts.append("Your list (Obsidian)\n" + list.prefix(12).map { item in
                item.note.map { "• \(item.title)  — \($0)" } ?? "• \(item.title)"
            }.joined(separator: "\n"))
        }
        parts.append(TodayBoard.shared.summary())
        if let skip = SkipBoard.shared.notice {
            parts.append("She'd skip today: \(skip.title)\n\(skip.reason)")
            if let restart = skip.restartLine {
                parts.append("Tiny instead: \(restart)")
            }
        } else if let stale = HobbyBook.shared.stale() {
            parts.append("A tiny way back into \(stale.name): \(stale.restart)")
        }
        parts.append("Mycoto never edits your calendar or your notes, except adding new tasks to Task Inbox. Skipping is for today only.")
        return parts.joined(separator: "\n\n")
    }

    private func collectionDocument() -> NSAttributedString {
        let formatter = DateFormatter()
        formatter.dateFormat = "MMM d"
        let pages = MycotoDiary.shared.entries.suffix(4).reversed().map { "\(formatter.string(from: $0.at))  \($0.text)" }
        return ShelfType.collection(
            hobbies: HobbyBook.shared.hobbies,
            tasks: [],
            keepsakes: KeepsakeBook.shared.recent,
            keeps: KeepBook.shared.items,
            pages: Array(pages),
            lessons: MycotoMind.shared.insights(),
            craft: MycotoMind.shared.projects
        )
    }

    func toggleOverlay() {
        overlay.toggle(relativeTo: room.window)
        onMenuNeedsUpdate?()
    }

    func toggleDiary() {
        diary.toggle(relativeTo: room.window)
        onMenuNeedsUpdate?()
    }

    var isDiaryVisible: Bool { diary.isVisible }

    /// Menu / hotkey: the same "work with me" mode as the clock.
    func toggleFocus() {
        LoopTalk.shared.startWork()
    }

    private func presentPetFromDoor() {
        pet.chatAnchor = nil
        pet.showFront(at: room.doorScreenOrigin())
        pendingAfterSummon?()
        pendingAfterSummon = nil
    }

    private func receiveHome() {
        pet.hideFront()
        room.enterThroughDoor()
        KeepsakeBook.shared.collectTrip()
    }

    private func considerGoingHome() {
        guard isOutFront, !pet.isChatting else { return }
        if Date().timeIntervalSince(pet.lastInteraction) >= Companion.lonelyAfter {
            sendHome()
        }
    }
}
