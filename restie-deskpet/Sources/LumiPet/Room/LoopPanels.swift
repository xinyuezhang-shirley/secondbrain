import AppKit
import UniformTypeIdentifiers

/// Desk → corkboard and hobby pages. Shelf → keepsakes. Mailbox → reminders.
final class LoopPanels {
    let board = CardPanel()
    let shelf = CardPanel()
    let mail = CardPanel()
    private let secondBrain = SecondBrainPanel()
    weak var room: NSWindow?

    private var pageHobbyId: String?
    private var editing = false
    private var shelfFilter = "all"      // all, me, mycoto, or a hobby id
    private var shelfDetail: ShelfDetail?
    private var addingFor: String??      // non-nil while the add sheet is open; inner value is the hobby tag
    private var pendingImage: URL?
    private var pendingPaste: NSImage?
    private var writingNote = false

    private enum ShelfDetail {
        case mine(String)
        case hers(title: String, body: String)
    }

    init() {
        NotificationCenter.default.addObserver(forName: HobbyLoop.changed, object: nil, queue: .main) { [weak self] _ in
            if self?.board.isVisible == true { self?.board.rebuild() }
        }
        NotificationCenter.default.addObserver(forName: MyKeepsakes.changed, object: nil, queue: .main) { [weak self] _ in
            if self?.shelf.isVisible == true { self?.shelf.rebuild() }
            if self?.board.isVisible == true { self?.board.rebuild() }
        }
        NotificationCenter.default.addObserver(forName: Mailbox.changed, object: nil, queue: .main) { [weak self] _ in
            if self?.mail.isVisible == true { self?.mail.rebuild() }
        }
    }

    func reposition() {
        guard let room else { return }
        [board, shelf, mail].forEach { $0.reposition(relativeTo: room) }
    }

    // MARK: - Corkboard

    func showBoard() {
        guard let room else { return }
        pageHobbyId = nil
        editing = false
        board.onBack = nil
        board.show(title: "Corkboard", hint: "this week's tiny steps on top. every hobby's goal and progress below.", relativeTo: room, size: NSSize(width: 420, height: 560)) { [weak self] b in
            self?.buildBoard(b)
        }
    }

    private func buildBoard(_ b: CardBuilder) {
        let loop = HobbyLoop.shared
        b.chips([("Second Brain · goals & what next", { [weak self] in
            guard let self else { return }; self.secondBrain.room = self.room; self.secondBrain.show()
        })], primary: true)
        b.section("this week")
        let notes = loop.thisWeek.map { p -> (title: String, sub: String, action: () -> Void) in
            let name = loop.hobby(p.hobbyId)?.name ?? ""
            return (p.step, "\(name) · \(HobbyLoop.whenLabel(p.date))", { LoopTalk.shared.tapNote(p.id) })
        }
        if notes.isEmpty, loop.hobbies.isEmpty {
            b.mute("no promises yet. start with a hobby you've been missing.")
        }
        b.notes(notes, addSlot: loop.canPromise && !loop.hobbies.isEmpty ? { [weak self] in self?.chooseHobbyForStep() } : nil)
        if !loop.canPromise { b.mute("three promises is the most. finish or move one to add another.") }

        b.section("hobbies")
        for hobby in loop.hobbies {
            b.card(title: hobby.name, lines: cardLines(hobby), path: path(hobby)) { [weak self] in self?.showPage(hobby.id) }
        }
        b.chips([("+ new hobby", { LoopTalk.shared.startNewHobby() })], primary: true)

        if !loop.someday.isEmpty {
            b.section("someday")
            for hobby in loop.someday {
                b.card(title: hobby.name, lines: ["saved for later", "last: \(HobbyLoop.ago(hobby.lastDoneAt))"], path: nil) { [weak self] in
                    self?.showPage(hobby.id)
                }
            }
        }
    }

    private func cardLines(_ hobby: LoopHobby) -> [String] {
        var lines: [String] = []
        if hobby.kind == .goal, let goal = hobby.goal {
            lines.append(goal)
        } else {
            let n = HobbyLoop.shared.sessionsThisMonth(hobby.id)
            lines.append("keep it in my life · " + (n == 0 ? "not yet this month" : "\(n) session\(n == 1 ? "" : "s") this month"))
        }
        lines.append("last: \(HobbyLoop.ago(hobby.lastDoneAt))")
        return lines
    }

    private func path(_ hobby: LoopHobby) -> [Bool?]? {
        guard hobby.kind == .goal, !hobby.checkpoints.isEmpty else { return nil }
        let current = hobby.checkpoints.firstIndex { $0.doneAt == nil }
        return hobby.checkpoints.enumerated().map { i, cp in cp.doneAt != nil ? true : (i == current ? false : nil) }
    }

    private func chooseHobbyForStep() {
        let hobbies = HobbyLoop.shared.hobbies.filter { HobbyLoop.shared.openPromise(for: $0.id) == nil }
        if hobbies.count == 1 { LoopTalk.shared.planNextStep(hobbies[0].id); return }
        let pool = hobbies.isEmpty ? HobbyLoop.shared.hobbies : hobbies
        var chips: [(id: String, label: String)] = pool.prefix(4).map { ($0.id, $0.name) }
        chips.append(("new", "+ new hobby"))
        TalkEngine.shared.prompt("a tiny step for which one?", chips) { id in
            if id == "new" { LoopTalk.shared.startNewHobby() } else { LoopTalk.shared.planNextStep(id) }
        }
    }

    // MARK: - Hobby page

    func showPage(_ hobbyId: String, editing startEditing: Bool = false) {
        guard let room, let hobby = HobbyLoop.shared.hobby(hobbyId) else { return }
        if pageHobbyId != hobbyId || startEditing { editing = startEditing }
        pageHobbyId = hobbyId
        board.onBack = { [weak self] in self?.showBoard() }
        board.show(title: hobby.name, hint: hobby.kind == .goal ? "goal, checkpoints, and what you've done." : "a hobby you're keeping in your life.", relativeTo: room) { [weak self] b in
            self?.buildPage(b, hobbyId)
        }
    }

    private func buildPage(_ b: CardBuilder, _ hobbyId: String) {
        guard let hobby = HobbyLoop.shared.hobby(hobbyId) else { return }
        let f = DateFormatter()
        f.dateFormat = "MMM d"
        let started = f.string(from: Date(timeIntervalSince1970: hobby.startedAt))
        if hobby.kind == .goal, let goal = hobby.goal {
            b.section("goal")
            b.text(goal, size: 14, bold: true)
            b.mute("started \(started)")
        } else {
            b.section("keep it in my life")
            let n = HobbyLoop.shared.sessionsThisMonth(hobby.id)
            b.text("\(n) session\(n == 1 ? "" : "s") this month", size: 13, bold: true)
            b.mute("started \(started) · last: \(HobbyLoop.ago(hobby.lastDoneAt))")
        }
        if let why = hobby.why, !why.isEmpty { b.mute("why: \(why)") }
        if !editing {
            b.chips([("✎ edit name, goal, checkpoints", { [weak self] in
                self?.editing = true
                self?.board.rebuild()
            })])
        }

        if editing {
            buildEditor(b, hobby)
            return
        }

        let step = HobbyLoop.shared.openPromise(for: hobby.id)
        if hobby.kind == .goal, !hobby.checkpoints.isEmpty {
            b.section("checkpoints")
            b.trail(hobby.checkpoints, stepUnderCurrent: step.map { "\($0.step) · \(HobbyLoop.whenLabel($0.date))" })
        } else if let step {
            b.section("this week")
            b.text("\(step.step) · \(HobbyLoop.whenLabel(step.date))", size: 12, color: Ink.note)
        }

        b.chips([("plan next step with Mycoto", { LoopTalk.shared.planNextStep(hobbyId) })], primary: true)

        let mine = MyKeepsakes.shared.forHobby(hobby.id)
        let entries = HobbyLoop.shared.entries(for: hobby.id).filter { $0.kind != "session" }
        if !mine.isEmpty || !entries.isEmpty {
            b.section("recent")
            if !mine.isEmpty {
                b.tiles(mine.prefix(6).map { item in
                    (image: MyKeepsakes.shared.imageURL(item).flatMap { NSImage(contentsOf: $0) },
                     text: item.caption.isEmpty ? (item.note ?? "") : item.caption,
                     tag: f.string(from: Date(timeIntervalSince1970: item.at)),
                     action: { [weak self] in self?.showShelf(mine: item.id) })
                })
            }
            for entry in entries.prefix(10) {
                let date = f.string(from: Date(timeIntervalSince1970: entry.at))
                let mark = entry.kind == "checkpoint" ? "★ reached" : (entry.kind == "progress" ? "~ progress on" : "✓")
                b.text("\(date)  \(mark) \(entry.text)", size: 11, color: entry.kind == "checkpoint" ? MycotoInk.pink : MycotoInk.bone)
            }
        }

        b.divider()
        var actions: [(String, () -> Void)] = []
        if hobby.status == .active {
            actions.append(("save for later", {
                HobbyLoop.shared.saveForLater(hobbyId: hobbyId)
                Mailbox.shared.system("\(hobby.name) moved to Someday on the corkboard.")
            }))
            actions.append(("let it go", { [weak self] in
                HobbyLoop.shared.letGo(hobbyId: hobbyId)
                TalkEngine.shared.say("letting \(hobby.name) go. it'll be here if you want it back.")
                self?.showBoard()
            }))
        } else {
            actions.append(("bring it back", { HobbyLoop.shared.bringBack(hobbyId) }))
        }
        b.chips(actions)
    }

    private func buildEditor(_ b: CardBuilder, _ hobby: LoopHobby) {
        b.section("edit")
        b.mute("name")
        b.field("characters", value: hobby.name, button: "rename") { text in
            HobbyLoop.shared.rename(hobby.id, to: text)
            TalkEngine.shared.say("okay. it's \(text) now.")
        }
        b.mute("goal, in your own words (leave empty to just keep it in your life)")
        b.field("play the song from my favorite movie", value: hobby.goal ?? "", button: "save") { text in
            HobbyLoop.shared.updateHobby(hobby.id, goal: text, why: nil, checkpoints: nil)
        }
        let done = hobby.checkpoints.filter { $0.doneAt != nil }
        let open = hobby.checkpoints.filter { $0.doneAt == nil }
        b.mute("checkpoints: drag ⠿ to reorder, click to rename, × to remove")
        for cp in done { b.text("✓ \(cp.title)", size: 12, color: MycotoInk.mute) }
        if !open.isEmpty {
            let editor = CheckpointEditor(width: b.innerWidth, items: open.map { (id: Optional($0.id), title: $0.title) })
            editor.onChange = { items in HobbyLoop.shared.setOpenCheckpoints(hobby.id, items) }
            b.custom(editor, height: CGFloat(open.count) * CheckpointEditor.rowHeight)
        }
        b.field("add a checkpoint", button: "+ add") { text in
            let items = open.map { (id: Optional($0.id), title: $0.title) } + [(id: nil, title: text)]
            HobbyLoop.shared.setOpenCheckpoints(hobby.id, items)
        }
        b.mute("why it matters, one sentence")
        b.field("so I have something that's just mine", value: hobby.why ?? "", button: "save") { text in
            HobbyLoop.shared.updateHobby(hobby.id, goal: nil, why: text, checkpoints: nil)
        }
        b.chips([("done editing", { [weak self] in
            self?.editing = false
            self?.board.rebuild()
        })], primary: true)
    }

    // MARK: - Keepsakes (shelf)

    /// Opens the archive. `addFor` opens the add sheet tagged with that hobby; `mine` opens one keepsake.
    func showShelf(filter: String? = nil, addFor hobbyId: String? = nil, mine: String? = nil) {
        if let filter { shelfFilter = filter }
        shelfDetail = mine.map { .mine($0) }
        writingNote = false
        pendingImage = nil
        pendingPaste = nil
        addingFor = nil
        openShelf()
        if let hobbyId {
            addingFor = .some(hobbyId)
            chooseImage()
        }
    }

    private func openShelf() {
        guard let room else { return }
        shelf.onBack = (shelfDetail != nil || addingFor != nil) ? { [weak self] in
            self?.shelfDetail = nil
            self?.addingFor = nil
            self?.writingNote = false
            self?.pendingImage = nil
            self?.pendingPaste = nil
            self?.openShelf()
        } : nil
        shelf.show(title: "Keepsakes", hint: "what you did, and what Mycoto brought back. yours and hers stay separate.", relativeTo: room, size: NSSize(width: 440, height: 560)) { [weak self] b in
            self?.buildShelf(b)
        }
    }

    private func buildShelf(_ b: CardBuilder) {
        if let tag = addingFor {
            buildAdd(b, hobbyId: tag)
            return
        }
        if let detail = shelfDetail {
            buildDetail(b, detail)
            return
        }
        var filters: [(String, () -> Void)] = [("all", "All"), ("me", "Me"), ("mycoto", "Mycoto")].map { key, label in
            (shelfFilter == key ? "● \(label)" : label, { [weak self] in self?.shelfFilter = key; self?.shelf.rebuild(keepScroll: false) })
        }
        for hobby in HobbyLoop.shared.allHobbies.prefix(5) {
            filters.append((shelfFilter == hobby.id ? "● \(hobby.name)" : hobby.name, { [weak self] in
                self?.shelfFilter = hobby.id
                self?.shelf.rebuild(keepScroll: false)
            }))
        }
        b.chips(filters)
        b.chips([
            ("+ photo", { [weak self] in self?.addingFor = .some(nil); self?.chooseImage() }),
            ("+ paste image", { [weak self] in self?.pasteImage() }),
            ("+ write a note", { [weak self] in
                self?.addingFor = .some(nil)
                self?.writingNote = true
                self?.openShelf()
            })
        ], primary: true)

        let f = DateFormatter()
        f.dateFormat = "MMM d"
        let mine = MyKeepsakes.shared.items.filter { item in
            switch shelfFilter {
            case "all", "me": return true
            case "mycoto": return false
            default: return item.hobbyId == shelfFilter
            }
        }
        if shelfFilter == "all" || shelfFilter == "me", !MyKeepsakes.shared.pinned.isEmpty {
            b.section("on the shelf")
            b.tiles(MyKeepsakes.shared.pinned.map { tile($0, f) })
        }
        if !mine.isEmpty {
            b.section(shelfFilter == "all" ? "yours" : (HobbyLoop.shared.hobby(shelfFilter)?.name ?? "yours"))
            b.tiles(mine.map { tile($0, f) })
        } else if shelfFilter != "mycoto" {
            b.mute("nothing of yours yet. after you do a tiny step, Mycoto will offer to save one.")
        }
        if shelfFilter == "all" || shelfFilter == "mycoto" {
            b.section("Mycoto's")
            var hers: [(image: NSImage?, text: String, tag: String, action: () -> Void)] = []
            for project in MycotoMind.shared.projects where project.sessions > 0 || !project.finished.isEmpty {
                let body = "\(project.project)\n\n\(MycotoMind.stage(project))" + (project.lastPiece.map { "\nlast: \($0)" } ?? "")
                hers.append((nil, project.project, "her project", { [weak self] in self?.showHers(project.project, body) }))
            }
            for thing in KeepsakeBook.shared.items.prefix(12) {
                hers.append((nil, thing.title, f.string(from: Date(timeIntervalSince1970: thing.at)), { [weak self] in self?.showHers(thing.title, thing.story) }))
            }
            for page in MycotoDiary.shared.entries.suffix(6).reversed() {
                hers.append((nil, page.text, "diary · \(f.string(from: page.at))", { [weak self] in self?.showHers("a diary page", page.text) }))
            }
            if hers.isEmpty { b.mute("she hasn't brought anything back yet.") } else { b.tiles(hers) }
        }
    }

    private func tile(_ item: MyKeepsake, _ f: DateFormatter) -> (image: NSImage?, text: String, tag: String, action: () -> Void) {
        let hobby = item.hobbyId.flatMap { HobbyLoop.shared.hobby($0)?.name } ?? "keepsake"
        return (MyKeepsakes.shared.imageURL(item).flatMap { NSImage(contentsOf: $0) },
                item.caption.isEmpty ? (item.note ?? "") : item.caption,
                "\(hobby) · \(f.string(from: Date(timeIntervalSince1970: item.at)))",
                { [weak self] in self?.shelfDetail = .mine(item.id); self?.openShelf() })
    }

    private func showHers(_ title: String, _ body: String) {
        shelfDetail = .hers(title: title, body: body)
        openShelf()
    }

    private func buildDetail(_ b: CardBuilder, _ detail: ShelfDetail) {
        switch detail {
        case .hers(let title, let body):
            b.section("Mycoto's")
            b.text(title, size: 14, bold: true)
            b.text(body, size: 12, color: MycotoInk.mute)
        case .mine(let id):
            guard let item = MyKeepsakes.shared.items.first(where: { $0.id == id }) else { return }
            if let url = MyKeepsakes.shared.imageURL(item), let image = NSImage(contentsOf: url) { b.image(image) }
            if !item.caption.isEmpty { b.text(item.caption, size: 13, bold: true) }
            if let note = item.note, !note.isEmpty { b.text(note) }
            let f = DateFormatter()
            f.dateFormat = "MMM d, yyyy"
            let hobby = item.hobbyId.flatMap { HobbyLoop.shared.hobby($0)?.name }
            b.mute([hobby, f.string(from: Date(timeIntervalSince1970: item.at))].compactMap { $0 }.joined(separator: " · "))
            if item.pinned {
                b.chips([("take off the shelf", { MyKeepsakes.shared.unpin(id) })])
            } else if MyKeepsakes.shared.pinned.count < MyKeepsakes.pinLimit {
                b.chips([("pin to the shelf", { MyKeepsakes.shared.pin(id) })], primary: true)
            } else {
                b.mute("the shelf is full. pin this instead of:")
                b.chips(MyKeepsakes.shared.pinned.map { old in
                    (old.caption.isEmpty ? "that one" : String(old.caption.prefix(18)), { MyKeepsakes.shared.pin(id, replacing: old.id) })
                })
            }
        }
    }

    // MARK: - Add a keepsake (≤3 taps from her prompt: photo, optional caption, save)

    private func buildAdd(_ b: CardBuilder, hobbyId: String?) {
        b.section(writingNote ? "write a note" : "save a keepsake")
        if let pendingImage, let image = NSImage(contentsOf: pendingImage) { b.image(image, maxHeight: 220) }
        if let pendingPaste { b.image(pendingPaste, maxHeight: 220) }
        if pendingImage == nil, pendingPaste == nil, !writingNote {
            b.chips([
                ("choose a photo", { [weak self] in self?.chooseImage() }),
                ("paste image", { [weak self] in self?.pasteImage() }),
                ("write a note instead", { [weak self] in self?.writingNote = true; self?.shelf.rebuild() })
            ], primary: true)
            return
        }
        let tagged = addingFor ?? nil
        var tags: [(String, () -> Void)] = HobbyLoop.shared.allHobbies.prefix(5).map { hobby in
            (tagged == hobby.id ? "● \(hobby.name)" : hobby.name, { [weak self] in self?.addingFor = .some(hobby.id); self?.shelf.rebuild() })
        }
        tags.append((tagged == nil ? "● no hobby" : "no hobby", { [weak self] in self?.addingFor = .some(nil); self?.shelf.rebuild() }))
        b.mute("hobby")
        b.chips(tags)
        b.mute(writingNote ? "the note" : "caption (optional)")
        let field = b.field(writingNote ? "what you did, what it felt like" : "first time all four chords", button: "save") { [weak self] text in
            self?.saveKeepsake(text)
        }
        if !writingNote {
            b.chips([("save without a caption", { [weak self] in self?.saveKeepsake("") })])
        }
        shelf.focus(field)
    }

    private func chooseImage() {
        openShelf()
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.image]
        panel.allowsMultipleSelection = false
        panel.message = "Pick a photo for this keepsake"
        NSApp.activate(ignoringOtherApps: true)
        panel.begin { [weak self] response in
            guard let self else { return }
            if response == .OK, let url = panel.url {
                self.pendingImage = url
                if self.addingFor == nil { self.addingFor = .some(nil) }
            }
            self.openShelf()
        }
    }

    private func pasteImage() {
        guard let image = NSImage(pasteboard: NSPasteboard.general) else {
            TalkEngine.shared.say("there's no image on your clipboard. copy one first.")
            return
        }
        pendingPaste = image
        if addingFor == nil { addingFor = .some(nil) }
        openShelf()
    }

    private func saveKeepsake(_ text: String) {
        let hobbyId = addingFor ?? nil
        if let pendingPaste {
            MyKeepsakes.shared.add(caption: text, pasted: pendingPaste, hobbyId: hobbyId)
        } else if writingNote {
            guard !text.isEmpty else { return }
            MyKeepsakes.shared.add(caption: "", note: text, image: nil, hobbyId: hobbyId)
        } else {
            MyKeepsakes.shared.add(caption: text, note: nil, image: pendingImage, hobbyId: hobbyId)
        }
        addingFor = nil
        pendingImage = nil
        pendingPaste = nil
        writingNote = false
        shelfFilter = hobbyId ?? "me"
        openShelf()
        TalkEngine.shared.say("saved. it's on the shelf with your things.")
    }

    // MARK: - Mailbox

    func showMail() {
        guard let room else { return }
        mail.show(title: "Mailbox", hint: "reminders at the times you picked. conversations are in her \"!\".", relativeTo: room, size: NSSize(width: 360, height: 420)) { b in
            let f = DateFormatter()
            f.dateFormat = "EEE h:mm a"
            let items = Mailbox.shared.items
            if items.isEmpty { b.mute("no mail yet. reminders show up here at the time you promised.") }
            for item in items.prefix(20) {
                b.text(item.text, size: 12, bold: item.unread)
                b.mute(f.string(from: Date(timeIntervalSince1970: item.at)))
                if let id = item.promiseId, HobbyLoop.shared.promise(id)?.state == .open {
                    b.chips([("work with me", { LoopTalk.shared.chooseLength(id) })])
                }
                b.divider()
            }
        }
    }
}
