import AppKit

/// Debug only: with MYCOTO_SNAPSHOT=<folder>, saves PNGs of the room and the loop panels, then quits.
/// Used to check layouts without screen-recording permission. Never runs otherwise.
enum DebugSnapshot {
    static func runIfRequested(room: RoomController, panels: LoopPanels, pet: PetController, scripted: @escaping (@escaping (HobbyChat) -> Void) -> Void) {
        guard let dir = ProcessInfo.processInfo.environment["MYCOTO_SNAPSHOT"] else { return }
        let out = URL(fileURLWithPath: dir)
        func save(_ view: NSView?, _ name: String) {
            guard let view, let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { return }
            view.cacheDisplay(in: view.bounds, to: rep)
            try? rep.representation(using: .png, properties: [:])?.write(to: out.appendingPathComponent(name + ".png"))
        }
        let steps: [(Double, () -> Void)] = [
            (3, {
                save(room.view, "1-room")
            }),
            (3.5, { LoopTalk.shared.tapMycoto() }),
            (4.5, { save(room.view, "2-room-checkin") }),
            (5, { panels.showBoard() }),
            (6, { save(panels.board.snapshotView, "3-corkboard") }),
            (6.5, {
                if let id = HobbyLoop.shared.hobbies.first?.id { panels.showPage(id) }
            }),
            (7.5, { save(panels.board.snapshotView, "4-hobby-page") }),
            (8, { panels.showShelf() }),
            (9, { save(panels.shelf.snapshotView, "5-keepsakes") }),
            (9.5, { panels.shelf.hide(); panels.board.hide(); scripted { $0.beginOnboarding() } }),
            (10.5, { save(pet.chatSnapshotView, "6-chat-tour") }),
            (11, { pet.hobbyChat.pick("ok") }),
            (12, { save(pet.chatSnapshotView, "7-chat-missing") }),
            (12.5, { _ = pet.hobbyChat.receive("guitar") }),
            (13, { pet.hobbyChat.pick("goal") }),
            (13.5, { _ = pet.hobbyChat.receive("play the song from my favorite movie") }),
            (22, { save(pet.chatSnapshotView, "8-chat-checkpoints") }),
            (22.5, { NSApp.terminate(nil) })
        ]
        if ProcessInfo.processInfo.environment["MYCOTO_SNAPSHOT_FLOW"] == "edit" {
            let flow: [(Double, () -> Void)] = [
                (3, { if let h = HobbyLoop.shared.hobbies.first(where: { $0.kind == .goal }) { panels.showPage(h.id, editing: true) } }),
                (4, { save(panels.board.snapshotView, "e1-editor") }),
                (4.5, { NSApp.terminate(nil) })
            ]
            for (delay, step) in flow { DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: step) }
            return
        }
        // MYCOTO_SNAPSHOT_FLOW=reschedule: tap the first promise and walk the reschedule flow.
        if ProcessInfo.processInfo.environment["MYCOTO_SNAPSHOT_FLOW"] == "reschedule" {
            let id = HobbyLoop.shared.thisWeek.first?.id ?? ""
            let flow: [(Double, () -> Void)] = [
                (3, { save(room.view, "r1-strip") }),
                (3.5, { LoopTalk.shared.tapNote(id) }),
                (4.5, { save(room.view, "r2-note") }),
                (5, { TalkEngine.shared.answer("move") }),
                (6, { save(room.view, "r3-when") }),
                (6.5, { TalkEngine.shared.answer("day") }),
                (7.5, { save(room.view, "r4-day") }),
                (8, { if let first = TalkEngine.shared.talkChoices.first { TalkEngine.shared.answer(first.id) } }),
                (9, {
                    save(room.view, "r5-moved")
                    if let p = HobbyLoop.shared.promise(id) { print("debug moved to \(p.date)") }
                }),
                (9.5, { NSApp.terminate(nil) })
            ]
            for (delay, step) in flow { DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: step) }
            return
        }
        for (delay, step) in steps {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: step)
        }
    }
}
