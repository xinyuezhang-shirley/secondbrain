import Foundation

struct Keepsake: Codable {
    var id: String
    var title: String
    var story: String
    var fromActivity: String
    var hobbyName: String?
    var at: TimeInterval
}

extension Keepsake {
    /// The same souvenir in her own voice, for anything she says out loud ("I", never "she").
    var spoken: String {
        let line: String
        switch fromActivity {
        case "sketch": line = "I sketched for a while and kept a scrap."
        case "journal": line = "I wrote for a bit, then folded one page to keep."
        case "read_shelf", "read_bed", "read_rug": line = "I read a little and kept my place."
        case "look_window", "look_moon": line = "I sat at the window and came back with a thought."
        case "listen_music": line = "I listened to a song and kept one bar of it."
        case "sit_think": line = "I sat with a worry and wrote down one word."
        case "work_computer": line = "I stayed at my desk and kept one good line."
        case "peek_door", "wave": line = "I stepped outside and brought a pebble home."
        default: line = "I kept it."
        }
        guard let name = hobbyName,
              let hobby = HobbyBook.shared.hobbies.first(where: { $0.name == name }) else { return line }
        return line + " it was for my project: \(MycotoMind.shared.craft(for: hobby).project)."
    }
}

/// Things Mycoto brings back after she actually does something.
final class KeepsakeBook {
    static let shared = KeepsakeBook()

    private(set) var items: [Keepsake] = []

    init() { load() }

    func collect(activity: String, world: LifeWorld) {
        guard souvenir(for: activity) != nil else { return }
        let day = LifeMemory.dayStamp(world.now)
        if items.contains(where: {
            $0.fromActivity == activity && LifeMemory.dayStamp(Date(timeIntervalSince1970: $0.at)) == day
        }) {
            return
        }
        let hobby = HobbyBook.shared.hobbies.first {
            ShirleyDay.activity(for: $0, hour: world.hour) == activity
        }
        guard let made = make(activity: activity, hobby: hobby) else { return }
        items.insert(made, at: 0)
        if items.count > 24 { items.removeLast(items.count - 24) }
        save()
        writeShelf(made)
    }

    func collectTrip() {
        var world = LifeWorld()
        world.hour = Double(Calendar.current.component(.hour, from: Date()))
        collect(activity: "peek_door", world: world)
    }

    var recent: [Keepsake] { Array(items.prefix(8)) }

    private func souvenir(for activity: String) -> (String, String)? {
        switch activity {
        case "sketch": return ("a tiny scrap", "She sat with drawing and brought back a scrap.")
        case "journal": return ("a folded page", "She wrote, then folded one page for the shelf.")
        case "read_shelf", "read_bed", "read_rug": return ("a bookmark", "She read a little and kept the place.")
        case "look_window", "look_moon": return ("a window note", "She went to the window and came back with a thought.")
        case "listen_music": return ("a hummed bar", "She sat in a song and kept one bar.")
        case "sit_think": return ("a circled word", "She sat with a doubt and kept the word.")
        case "work_computer": return ("a half-done line", "She stayed with the same lock-in and kept one line.")
        case "peek_door", "wave": return ("a pocket pebble", "She stepped out and brought a pebble home.")
        default: return nil
        }
    }

    private func make(activity: String, hobby: Hobby?) -> Keepsake? {
        guard let pair = souvenir(for: activity) else { return nil }
        var story = pair.1
        if let hobby {
            let mine = MycotoMind.shared.craft(for: hobby)
            if let piece = mine.lastPiece {
                story = "\(pair.1) It's \(piece). (\(MycotoMind.stage(mine)).)"
            } else {
                story = "\(pair.1) She's starting \(mine.project)."
            }
        }
        return Keepsake(
            id: UUID().uuidString,
            title: pair.0,
            story: story,
            fromActivity: activity,
            hobbyName: hobby?.name,
            at: Date().timeIntervalSince1970
        )
    }

    private func writeShelf(_ item: Keepsake) {
        MycotoPaths.seedShelf()
        let dir = MycotoPaths.shelf.appendingPathComponent("keepsakes", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent("\(item.id).txt")
        let text = "\(item.title)\n\n\(item.story)\n"
        try? text.write(to: url, atomically: true, encoding: .utf8)
    }

    private func load() {
        guard let data = try? Data(contentsOf: MycotoPaths.keepsakes),
              let decoded = try? JSONDecoder().decode([Keepsake].self, from: data) else { return }
        items = decoded
    }

    private func save() {
        if let data = try? JSONEncoder().encode(items) {
            try? data.write(to: MycotoPaths.keepsakes, options: .atomic)
        }
    }
}
