import Foundation

enum AppCategory: String {
    case focus, media, chat, browser, other
}

enum AppCategories {
    private static var cached: [AppCategory: [String]] = load()
    private static var loadedAt = Date.distantPast

    static func category(name: String, bundle: String) -> AppCategory {
        if Date().timeIntervalSince(loadedAt) > 30 {
            cached = load()
        }
        let hay = (name + " " + bundle).lowercased()
        for key in [AppCategory.focus, .media, .chat, .browser] {
            if (cached[key] ?? []).contains(where: { hay.contains($0.lowercased()) }) {
                return key
            }
        }
        return .other
    }

    private static func load() -> [AppCategory: [String]] {
        loadedAt = Date()
        MycotoPaths.seedCategoriesIfNeeded()
        let url = FileManager.default.fileExists(atPath: MycotoPaths.categories.path)
            ? MycotoPaths.categories
            : Bundle.main.url(forResource: "app-categories", withExtension: "json", subdirectory: "room/data")
        guard let url, let data = try? Data(contentsOf: url),
              let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return [:]
        }
        func list(_ key: String) -> [String] { root[key] as? [String] ?? [] }
        return [
            .focus: list("focus"),
            .media: list("media"),
            .chat: list("chat"),
            .browser: list("browser")
        ]
    }
}
