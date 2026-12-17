import Foundation

/// Shirley's Google Calendar, as the Obsidian Mycoto sees it.
/// The Obsidian pet keeps the secret iCal links in Obsidian's secret storage, fetches them,
/// and writes the next 14 days of events to ~/Library/Application Support/Mycoto/google-calendar.json
/// (local only, never in the iCloud vault). This reads that file. Read-only.
struct CalendarEvent {
    var title: String
    var start: Date
    var end: Date
    var allDay: Bool
}

final class GoogleCalendar {
    static let shared = GoogleCalendar()

    private var events: [CalendarEvent] = []
    private var linked = false
    private var writtenAt: Date?
    private var lastRead = Date.distantPast
    private var lastModified: Date?

    private init() {}

    /// The Obsidian pet has a linked calendar and wrote it out at least once.
    var isLinked: Bool { refresh(); return linked && writtenAt != nil }

    /// Older than a day means Obsidian hasn't been open for a while.
    var isStale: Bool {
        refresh()
        guard let writtenAt else { return true }
        return Date().timeIntervalSince(writtenAt) > 24 * 3600
    }

    func events(on day: Date) -> [CalendarEvent] {
        refresh()
        let cal = Calendar.current
        let start = cal.startOfDay(for: day)
        let end = cal.date(byAdding: .day, value: 1, to: start) ?? day
        return events.filter { $0.start < end && $0.end > start }.sorted { $0.start < $1.start }
    }

    /// Timed events today, for "how full is today".
    func timedToday(now: Date = Date()) -> [CalendarEvent] {
        events(on: now).filter { !$0.allDay }
    }

    func next(after now: Date = Date()) -> CalendarEvent? {
        refresh()
        return events.filter { !$0.allDay && $0.start >= now }.min { $0.start < $1.start }
    }

    func inEvent(_ now: Date = Date()) -> Bool {
        refresh()
        return events.contains { !$0.allDay && $0.start <= now && now < $0.end }
    }

    /// First free 45-minute gap on that evening (6pm–10pm), on the hour or half hour.
    func freeEvening(on day: Date, now: Date = Date()) -> Date? {
        guard isLinked else { return nil }
        let cal = Calendar.current
        guard var slot = cal.date(bySettingHour: 18, minute: 0, second: 0, of: day),
              let last = cal.date(bySettingHour: 21, minute: 30, second: 0, of: day) else { return nil }
        let busy = events(on: day).filter { !$0.allDay }
        while slot <= last {
            let slotEnd = slot.addingTimeInterval(45 * 60)
            if slot > now, !busy.contains(where: { $0.start < slotEnd && $0.end > slot }) { return slot }
            slot = slot.addingTimeInterval(30 * 60)
        }
        return nil
    }

    private func refresh() {
        guard Date().timeIntervalSince(lastRead) > 30 else { return }
        lastRead = Date()
        let url = MycotoPaths.googleCalendar
        let modified = (try? url.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate
        guard modified != lastModified else { return }
        lastModified = modified
        guard let data = try? Data(contentsOf: url),
              let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            linked = false
            events = []
            writtenAt = nil
            return
        }
        linked = root["configured"] as? Bool ?? false
        writtenAt = (root["writtenAt"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) }
        let cal = Calendar.current
        events = (root["events"] as? [[String: Any]] ?? []).compactMap { e in
            let title = (e["title"] as? String) ?? "(no title)"
            if e["allDay"] as? Bool == true {
                guard let date = e["date"] as? String, let day = Self.ymd(date) else { return nil }
                return CalendarEvent(title: title, start: day, end: cal.date(byAdding: .day, value: 1, to: day) ?? day, allDay: true)
            }
            guard let s = e["start"] as? Double, let en = e["end"] as? Double else { return nil }
            return CalendarEvent(title: title, start: Date(timeIntervalSince1970: s / 1000), end: Date(timeIntervalSince1970: en / 1000), allDay: false)
        }
        // A multi-day event is listed once per day; keep one.
        var seen = Set<String>()
        events = events.filter { seen.insert("\($0.title)|\($0.start.timeIntervalSince1970)|\($0.allDay)").inserted }
    }

    private static func ymd(_ s: String) -> Date? {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        f.locale = Locale(identifier: "en_US_POSIX")
        return f.date(from: s)
    }
}
