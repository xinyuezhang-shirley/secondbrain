import Foundation

struct TodayItem {
    var id: String
    var title: String
    var at: Date
    var kind: String
    var due: Date? = nil
    var note: String? = nil
    var priority = 0
    var planned: Date? = nil
}

/// Today's Google Calendar events (through the Obsidian Mycoto) plus any legacy in-app tasks.
/// Titles stay on this Mac. She never edits the calendar.
final class TodayBoard {
    static let shared = TodayBoard()

    func refresh() {}

    func items(now: Date = Date()) -> [TodayItem] {
        let events = GoogleCalendar.shared.timedToday(now: now).map {
            TodayItem(id: "gcal:\($0.title):\($0.start.timeIntervalSince1970)", title: $0.title, at: $0.start, kind: "event")
        }
        return (events + TaskBook.shared.todayItems()).sorted { $0.at < $1.at }
    }

    func next(now: Date = Date()) -> TodayItem? {
        items(now: now).first { $0.at >= now.addingTimeInterval(-5 * 60) }
    }

    var packed: Bool { items().count >= 3 }

    func summary(now: Date = Date()) -> String {
        let list = items(now: now).filter { $0.kind == "event" }
        if list.isEmpty {
            if !GoogleCalendar.shared.isLinked {
                return "I can't see your calendar yet. Link Google Calendar in the Obsidian Mycoto and I'll see it too."
            }
            return "The calendar is clear today."
        }
        let stamp = DateFormatter()
        stamp.dateFormat = "h:mm a"
        return list.prefix(8).map { "\(stamp.string(from: $0.at))  \($0.title)" }.joined(separator: "\n")
    }
}
