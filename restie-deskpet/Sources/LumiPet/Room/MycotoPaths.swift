import Foundation

enum MycotoPaths {
    static var support: URL {
        let url = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Mycoto", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    static var roomState: URL { support.appendingPathComponent("room-state.json") }
    static var life: URL { support.appendingPathComponent("life.json") }
    static var overlayFlag: URL { support.appendingPathComponent("debug-overlay.on") }
    static var categories: URL { support.appendingPathComponent("app-categories.json") }
    static var weatherCache: URL { support.appendingPathComponent("weather-cache.json") }
    static var diary: URL { support.appendingPathComponent("diary.json") }
    static var vaultMemory: URL { support.appendingPathComponent("vault-memory.json") }
    static var hobbies: URL { support.appendingPathComponent("hobbies.json") }
    static var keeps: URL { support.appendingPathComponent("keeps.json") }
    static var tasks: URL { support.appendingPathComponent("tasks.json") }
    static var keepsakes: URL { support.appendingPathComponent("keepsakes.json") }
    static var mind: URL { support.appendingPathComponent("mind.json") }
    static var chatHistory: URL { support.appendingPathComponent("chat-history.json") }
    static var loop: URL { support.appendingPathComponent("loop.json") }
    /// Written by the Obsidian Mycoto plugin: the next 14 days of Google Calendar events.
    static var googleCalendar: URL { support.appendingPathComponent("google-calendar.json") }
    static var myKeepsakes: URL { support.appendingPathComponent("my-keepsakes.json") }
    static var mailbox: URL { support.appendingPathComponent("mailbox.json") }
    static var keepsakePhotos: URL {
        let url = support.appendingPathComponent("keepsake-photos", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }
    static var shelf: URL {
        let url = support.appendingPathComponent("shelf", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }
    static var diaryText: URL { shelf.appendingPathComponent("diary.txt") }
    static var projectRoot: URL? {
        let fromApp = Bundle.main.bundleURL
            .deletingLastPathComponent()
            .deletingLastPathComponent()
        if FileManager.default.fileExists(atPath: fromApp.appendingPathComponent("Sources/LumiPet").path) {
            return fromApp
        }
        let fallback = URL(fileURLWithPath: NSString("~/Desktop/Projects/Second Brain/restie-deskpet").expandingTildeInPath)
        if FileManager.default.fileExists(atPath: fallback.appendingPathComponent("Sources/LumiPet").path) {
            return fallback
        }
        return nil
    }

    static func seedCategoriesIfNeeded() {
        let dest = categories
        if FileManager.default.fileExists(atPath: dest.path) { return }
        let bundled = Bundle.main.url(forResource: "app-categories", withExtension: "json", subdirectory: "room/data")
            ?? URL(fileURLWithPath: "Sources/LumiPet/Resources/room/data/app-categories.json")
        try? FileManager.default.copyItem(at: bundled, to: dest)
    }

    static func seedShelf() {
        let fm = FileManager.default
        let folder = shelf
        let note = folder.appendingPathComponent("this is mycoto's shelf.txt")
        if !fm.fileExists(atPath: note.path) {
            let text = """
            Mycoto keeps her things here.

            diary.txt — pages she writes at the desk
            interests/ — things Shirley confirmed from the notebooks
            room-project — the whole room (code, art, sprites)

            Click the bookshelf in her room to open this folder.
            """
            try? text.write(to: note, atomically: true, encoding: .utf8)
        }
        let alias = folder.appendingPathComponent("room-project")
        if let project = projectRoot {
            _ = try? fm.removeItem(at: alias)
            try? fm.createSymbolicLink(at: alias, withDestinationURL: project)
        }
        if !fm.fileExists(atPath: diaryText.path) {
            try? "Mycoto has not written yet.\n".write(to: diaryText, atomically: true, encoding: .utf8)
        }
    }
}
