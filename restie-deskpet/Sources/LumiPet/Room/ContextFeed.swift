import AppKit
import CoreLocation
import IOKit.ps

final class ContextFeed: NSObject, CLLocationManagerDelegate {
    var now: () -> Date = { Date() }
    var focusSession: () -> (active: Bool, endsAt: Date?) = { (false, nil) }
    var unread: () -> Int = { 0 }
    var onUpdate: ((String) -> Void)?
    var latitude: Double { coord.lat }
    var longitude: Double { coord.lon }
    var weatherCondition: String { weather?.condition ?? "unknown" }
    var warpLabel: () -> String = { "1×" }
    var activityLabel: () -> String = { "—" }

    private let locationManager = CLLocationManager()
    private var timer: Timer?
    private var coord = (lat: SunMoon.stanford.lat, lon: SunMoon.stanford.lon)
    private var locationSource = "stanford-fallback"
    private var weather = WeatherClient.loadCache()
    private var lastWeatherFetch = Date.distantPast
    private var awaySince: Date?
    private var lastNonMycotoApp = (name: "Finder", category: AppCategory.other)
    private var locationAsked = false
    private var weatherInFlight = false
    private let musicQueue = DispatchQueue(label: "mycoto.music")
    private var lastMusic = MusicProbe.Result(playing: false, app: nil, tempo: nil, probed: false)
    private var musicAllowed = false

    func start() {
        MycotoPaths.seedCategoriesIfNeeded()
        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyKilometer
        askLocationOnce()
        publish()
        timer = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in
            self?.publish()
        }
        RunLoop.main.add(timer!, forMode: .common)
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in
            self?.musicAllowed = true
            self?.publish()
        }
    }

    func lifeWorld(now date: Date, occupancyAway: Bool) -> LifeWorld {
        let sun = SunMoon.snapshot(at: date, latitude: coord.lat, longitude: coord.lon)
        let cal = Calendar.current
        let parts = cal.dateComponents([.hour, .minute], from: date)
        let hour = Double(parts.hour ?? 0) + Double(parts.minute ?? 0) / 60
        let sunset = minutes(fromClock: sun.sunset)
        let nowMin = hour * 60
        let focus = focusSession()
        let app = frontApp()
        let calCtx = calendarContext()
        TodayBoard.shared.refresh()
        let today = TodayBoard.shared.items(now: date)
        return LifeWorld(
            now: date,
            hour: hour,
            elevation: sun.elevation,
            moonPhase: sun.moonPhase,
            raining: weather?.condition == "rain",
            tempC: weather?.tempC,
            cloudCover: weather?.cloudCover,
            minutesAfterSunset: nowMin - sunset,
            idleSeconds: idleSeconds(),
            appCategory: app.category.rawValue,
            frontApp: app.name,
            musicPlaying: lastMusic.playing,
            unread: unread() + (VaultBrain.shared.unreadLetter() == nil ? 0 : 1),
            focusActive: focus.active,
            calendarMinutes: calCtx.minutes,
            occupancyAway: occupancyAway,
            todayCount: today.count,
            nextEventTitle: TodayBoard.shared.next(now: date)?.title
        )
    }

    private func minutes(fromClock text: String) -> Double {
        let parts = text.split(separator: ":")
        guard parts.count == 2, let h = Double(parts[0]), let m = Double(parts[1]) else { return 18 * 60 }
        return h * 60 + m
    }

    func setPublishInterval(_ seconds: TimeInterval) {
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: max(0.4, seconds), repeats: true) { [weak self] _ in
            self?.publish()
        }
        if let timer { RunLoop.main.add(timer, forMode: .common) }
        publish()
    }

    private func json(_ value: String?) -> Any { value ?? NSNull() }
    private func json(_ value: Int?) -> Any { value ?? NSNull() }
    private func json(_ value: Double?) -> Any { value ?? NSNull() }
    private func num(_ value: Double, _ places: Int) -> NSNumber {
        let fmt = String(format: "%.\(places)f", value)
        return Decimal(string: fmt).map { NSDecimalNumber(decimal: $0) } ?? NSNumber(value: value)
    }

    func publish() {
        refreshWeatherIfNeeded()
        let date = now()
        let sun = SunMoon.snapshot(at: date, latitude: coord.lat, longitude: coord.lon)
        let idle = idleSeconds()
        updateAway(idle: idle)
        let app = frontApp()
        if musicAllowed {
            musicQueue.async { [weak self] in
                let music = MusicProbe.probe()
                DispatchQueue.main.async {
                    guard let self else { return }
                    let changed = music.playing != self.lastMusic.playing || music.app != self.lastMusic.app
                    self.lastMusic = music
                    if changed { self.publish() }
                }
            }
        }
        let music = lastMusic
        let cal = calendarContext()
        let focus = focusSession()
        let battery = batteryContext()
        let weatherObj: [String: Any] = {
            if let weather {
                return [
                    "condition": weather.condition,
                    "tempC": num(weather.tempC, 1),
                    "cloudCover": num(weather.cloudCover, 2),
                    "updatedAt": weather.updatedAt
                ]
            }
            return [
                "condition": "unknown",
                "tempC": NSNull(),
                "cloudCover": NSNull(),
                "updatedAt": NSNull()
            ]
        }()

        let context: [String: Any] = [
            "now": ContextStamp.iso(date),
            "sun": [
                "elevation": num(sun.elevation, 1),
                "azimuth": num(sun.azimuth, 1),
                "sunrise": sun.sunrise,
                "sunset": sun.sunset
            ],
            "moonPhase": num(sun.moonPhase, 2),
            "weather": weatherObj,
            "user": [
                "idleSeconds": Int(idle.rounded()),
                "frontApp": app.name,
                "appCategory": app.category.rawValue,
                "awayLongSince": json(awaySince.map { ContextStamp.iso($0) })
            ],
            "music": [
                "playing": music.playing,
                "app": json(music.app),
                "tempo": json(music.tempo)
            ],
            "calendar": [
                "nextEventMinutes": json(cal.minutes),
                "inMeeting": cal.inMeeting
            ],
            "focusSession": [
                "active": focus.active,
                "endsAt": json(focus.endsAt.map { ContextStamp.iso($0) })
            ],
            "battery": [
                "percent": json(battery.percent),
                "charging": battery.charging
            ],
            "unread": unread()
        ]
        let root: [String: Any] = [
            "context": context,
            "debug": [
                "phase": 4,
                "locationSource": locationSource,
                "locationAuth": locationAuthLabel(),
                "weather": weather == nil ? "none-yet" : "ok",
                "stateFile": MycotoPaths.roomState.path
            ]
        ]
        write(root)
        onUpdate?(overlayText(context: context, sun: sun, idle: idle, app: app, music: music, cal: cal, focus: focus, battery: battery))
    }

    private func askLocationOnce() {
        guard !locationAsked else { return }
        locationAsked = true
        let status = locationManager.authorizationStatus
        if status == .notDetermined {
            NSApp.activate(ignoringOtherApps: false)
            locationManager.requestWhenInUseAuthorization()
            return
        }
        applyLocationAuth(status)
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        applyLocationAuth(manager.authorizationStatus)
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let here = locations.last else { return }
        coord = (here.coordinate.latitude, here.coordinate.longitude)
        locationSource = "core-location"
        lastWeatherFetch = .distantPast
        publish()
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        locationSource = "stanford-fallback"
        coord = SunMoon.stanford
    }

    private func applyLocationAuth(_ status: CLAuthorizationStatus) {
        if status == .authorizedAlways || status == .authorized {
            locationManager.requestLocation()
            return
        }
        coord = SunMoon.stanford
        locationSource = "stanford-fallback"
    }

    private func locationAuthLabel() -> String {
        switch locationManager.authorizationStatus {
        case .notDetermined: return "notDetermined"
        case .restricted: return "restricted"
        case .denied: return "denied"
        case .authorizedAlways, .authorized: return "authorized"
        @unknown default: return "unknown"
        }
    }

    private func refreshWeatherIfNeeded() {
        guard !weatherInFlight, Date().timeIntervalSince(lastWeatherFetch) > 55 * 60 || weather == nil else { return }
        weatherInFlight = true
        lastWeatherFetch = Date()
        WeatherClient.fetch(lat: coord.lat, lon: coord.lon) { [weak self] snap in
            guard let self else { return }
            self.weatherInFlight = false
            if let snap {
                self.weather = snap
                WeatherClient.saveCache(snap)
                self.publish()
            }
        }
    }

    private func idleSeconds() -> Double {
        CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: CGEventType(rawValue: ~0)!)
    }

    private func updateAway(idle: Double) {
        if idle >= 900 {
            if awaySince == nil { awaySince = Date().addingTimeInterval(-idle) }
        } else {
            awaySince = nil
        }
    }

    private func frontApp() -> (name: String, category: AppCategory) {
        guard let app = NSWorkspace.shared.frontmostApplication else { return lastNonMycotoApp }
        let bundle = app.bundleIdentifier ?? ""
        if bundle == "com.shirley.mycoto.v5-9" { return lastNonMycotoApp }
        let name = app.localizedName ?? bundle
        let cat = AppCategories.category(name: name, bundle: bundle)
        lastNonMycotoApp = (name, cat)
        return lastNonMycotoApp
    }

    /// Google Calendar, through the Obsidian Mycoto. Apple Calendar is not used.
    private func calendarContext() -> (minutes: Int?, inMeeting: Bool) {
        let cal = GoogleCalendar.shared
        guard cal.isLinked else { return (nil, false) }
        let now = Date()
        let next = cal.next(after: now).flatMap { $0.start.timeIntervalSince(now) < 18 * 3600 ? $0 : nil }
        let minutes = next.map { max(0, Int($0.start.timeIntervalSince(now) / 60)) }
        return (minutes, cal.inEvent(now))
    }

    private func batteryContext() -> (percent: Int?, charging: Bool) {
        guard let blob = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
              let list = IOPSCopyPowerSourcesList(blob)?.takeRetainedValue() as? [CFTypeRef] else {
            return (nil, false)
        }
        for source in list {
            guard let info = IOPSGetPowerSourceDescription(blob, source)?.takeUnretainedValue() as? [String: Any],
                  let percent = info[kIOPSCurrentCapacityKey] as? Int else { continue }
            let charging = (info[kIOPSIsChargingKey] as? Bool) == true
                || (info[kIOPSPowerSourceStateKey] as? String) == (kIOPSACPowerValue as String)
            return (percent, charging)
        }
        return (nil, false)
    }

    private func write(_ root: [String: Any]) {
        guard JSONSerialization.isValidJSONObject(root),
              let data = try? JSONSerialization.data(withJSONObject: root, options: [.prettyPrinted, .sortedKeys]) else { return }
        try? data.write(to: MycotoPaths.roomState, options: .atomic)
    }

    private func overlayText(
        context: [String: Any],
        sun: SunMoon.Snapshot,
        idle: Double,
        app: (name: String, category: AppCategory),
        music: MusicProbe.Result,
        cal: (minutes: Int?, inMeeting: Bool),
        focus: (active: Bool, endsAt: Date?),
        battery: (percent: Int?, charging: Bool)
    ) -> String {
        let weatherLine: String = {
            if let weather {
                return "\(weather.condition)  \(weather.tempC)°C  cloud \(weather.cloudCover)"
            }
            return "pending"
        }()
        let away = awaySince.map { ContextStamp.iso($0) } ?? "—"
        let next = cal.minutes.map { "\($0) min" } ?? "—"
        let batt = battery.percent.map { "\($0)%\(battery.charging ? " charging" : "")" } ?? "—"
        return """
        Mycoto context  ·  phase 4
        activity \(activityLabel())
        warp    \(warpLabel())
        now     \(ContextStamp.iso(now()))
        sun     el \(sun.elevation)°  az \(sun.azimuth)°
        rise/set \(sun.sunrise) / \(sun.sunset)   moon \(sun.moonPhase)
        weather \(weatherLine)
        idle    \(Int(idle.rounded()))s   away \(away)
        front   \(app.name)  (\(app.category.rawValue))
        music   \(music.playing ? (music.app ?? "yes") : "off")
        cal     next \(next)   meeting \(cal.inMeeting ? "yes" : "no")
        focus   \(focus.active ? "active" : "off")
        battery \(batt)
        unread  \(unread())
        loc     \(locationSource)  (\(locationAuthLabel()))
        file    \(MycotoPaths.roomState.path)
        """
    }
}
