import Foundation

/// Game time for the room. Speed 1 is real time; 60 and 600 are warps.
final class WorldClock {
    private(set) var speed: Double = 1
    private var realAnchor = Date()
    private var gameAnchor = Date()

    func now() -> Date {
        gameAnchor.addingTimeInterval(Date().timeIntervalSince(realAnchor) * speed)
    }

    func setSpeed(_ newSpeed: Double) {
        gameAnchor = now()
        realAnchor = Date()
        speed = max(newSpeed, 0)
    }

    func setTime(_ date: Date) {
        gameAnchor = date
        realAnchor = Date()
    }

    func resetToNow() {
        gameAnchor = Date()
        realAnchor = Date()
        speed = 1
    }

    func jump(hours: Double) {
        setTime(now().addingTimeInterval(hours * 3600))
    }

    func jumpToHour(_ hour: Int, minute: Int = 0) {
        var cal = Calendar.current
        cal.timeZone = TimeZone.current
        var parts = cal.dateComponents([.year, .month, .day], from: now())
        parts.hour = hour
        parts.minute = minute
        parts.second = 0
        if let date = cal.date(from: parts) {
            setTime(date)
        }
    }
}
