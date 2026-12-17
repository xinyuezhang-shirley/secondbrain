import AppKit
import UserNotifications

/// Shirley's keepsakes: photos and notes of what she did. Mycoto's own things live in
/// KeepsakeBook, MycotoDiary, and her craft projects, and show under the "Mycoto" filter.
struct MyKeepsake: Codable {
    var id: String
    var caption: String
    var note: String?
    var imageFile: String?
    var hobbyId: String?
    var at: TimeInterval
    var pinned: Bool
}

final class MyKeepsakes {
    static let shared = MyKeepsakes()
    static let changed = Notification.Name("mycoto.keepsakes.changed")
    static let pinLimit = 4

    private(set) var items: [MyKeepsake] = []

    private init() { load() }

    var pinned: [MyKeepsake] { items.filter(\.pinned) }

    @discardableResult
    func add(caption: String, note: String?, image: URL?, hobbyId: String?) -> MyKeepsake {
        let id = UUID().uuidString
        var file: String?
        if let image {
            let ext = image.pathExtension.isEmpty ? "png" : image.pathExtension.lowercased()
            let name = "\(id).\(ext)"
            if (try? FileManager.default.copyItem(at: image, to: MycotoPaths.keepsakePhotos.appendingPathComponent(name))) != nil {
                file = name
            }
        }
        let item = MyKeepsake(
            id: id,
            caption: caption.trimmingCharacters(in: .whitespacesAndNewlines),
            note: note?.trimmingCharacters(in: .whitespacesAndNewlines),
            imageFile: file,
            hobbyId: hobbyId,
            at: Date().timeIntervalSince1970,
            pinned: false
        )
        items.insert(item, at: 0)
        save()
        return item
    }

    /// Saves a pasted image (clipboard) as a file, then adds it.
    @discardableResult
    func add(caption: String, pasted image: NSImage, hobbyId: String?) -> MyKeepsake? {
        guard let tiff = image.tiffRepresentation,
              let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) else { return nil }
        let temp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".png")
        guard (try? png.write(to: temp)) != nil else { return nil }
        defer { try? FileManager.default.removeItem(at: temp) }
        return add(caption: caption, note: nil, image: temp, hobbyId: hobbyId)
    }

    /// Pin to the shelf. Returns false when the shelf is full.
    @discardableResult
    func pin(_ id: String, replacing: String? = nil) -> Bool {
        if let replacing, let r = items.firstIndex(where: { $0.id == replacing }) { items[r].pinned = false }
        guard pinned.count < Self.pinLimit || items.first(where: { $0.id == id })?.pinned == true else { return false }
        guard let i = items.firstIndex(where: { $0.id == id }) else { return false }
        items[i].pinned = true
        save()
        return true
    }

    func unpin(_ id: String) {
        guard let i = items.firstIndex(where: { $0.id == id }) else { return }
        items[i].pinned = false
        save()
    }

    func imageURL(_ item: MyKeepsake) -> URL? {
        item.imageFile.map { MycotoPaths.keepsakePhotos.appendingPathComponent($0) }
    }

    func forHobby(_ hobbyId: String) -> [MyKeepsake] { items.filter { $0.hobbyId == hobbyId } }

    private func load() {
        guard let data = try? Data(contentsOf: MycotoPaths.myKeepsakes),
              let decoded = try? JSONDecoder().decode([MyKeepsake].self, from: data) else { return }
        items = decoded
    }

    private func save() {
        if let data = try? JSONEncoder().encode(items) {
            try? data.write(to: MycotoPaths.myKeepsakes, options: .atomic)
        }
        NotificationCenter.default.post(name: Self.changed, object: nil)
    }
}

// MARK: - Mailbox

/// The mailbox holds reminders and system messages. Conversations live in her "!". Never both.
struct MailItem: Codable {
    var id: String
    var text: String
    var kind: String // reminder, system
    var promiseId: String?
    var at: TimeInterval
    var unread: Bool
}

final class Mailbox {
    static let shared = Mailbox()
    static let changed = Notification.Name("mycoto.mailbox.changed")
    /// Push banners: a daily cap and quiet hours so it never feels naggy.
    private static let dailyCap = 3
    private static let quietFrom = 22
    private static let quietUntil = 8

    private(set) var items: [MailItem] = []
    private var bannerDay = ""
    private var bannerCount = 0

    private init() { load() }

    var hasUnread: Bool { items.contains(where: \.unread) }

    func remind(_ promise: LoopPromise, hobby: LoopHobby?) {
        let name = hobby?.name ?? "it"
        let text = "\(name) time? \(promise.step)."
        add(text, kind: "reminder", promiseId: promise.id)
        banner(title: "Mycoto", body: text)
    }

    func system(_ text: String) {
        add(text, kind: "system", promiseId: nil)
    }

    func markAllRead() {
        guard hasUnread else { return }
        for i in items.indices { items[i].unread = false }
        save()
    }

    static func requestBannerPermission() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    private func add(_ text: String, kind: String, promiseId: String?) {
        items.insert(MailItem(id: UUID().uuidString, text: text, kind: kind, promiseId: promiseId, at: Date().timeIntervalSince1970, unread: true), at: 0)
        if items.count > 40 { items.removeLast(items.count - 40) }
        save()
    }

    private func banner(title: String, body: String) {
        let now = Date()
        let hour = Calendar.current.component(.hour, from: now)
        if hour >= Self.quietFrom || hour < Self.quietUntil { return }
        let day = LifeMemory.dayStamp(now)
        if bannerDay != day { bannerDay = day; bannerCount = 0 }
        guard bannerCount < Self.dailyCap else { return }
        bannerCount += 1
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = nil
        let request = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request) { _ in }
    }

    private func load() {
        guard let data = try? Data(contentsOf: MycotoPaths.mailbox),
              let decoded = try? JSONDecoder().decode([MailItem].self, from: data) else { return }
        items = decoded
    }

    private func save() {
        if let data = try? JSONEncoder().encode(items) {
            try? data.write(to: MycotoPaths.mailbox, options: .atomic)
        }
        NotificationCenter.default.post(name: Self.changed, object: nil)
    }
}
