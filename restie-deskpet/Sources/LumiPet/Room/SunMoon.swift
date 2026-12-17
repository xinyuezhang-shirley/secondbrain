import Foundation

/// NOAA solar calculator (GML solcalc) plus a simple synodic moon phase.
/// Coordinates are WGS84 degrees. Times are the caller's calendar timezone.
enum SunMoon {
    static let stanford = (lat: 37.43, lon: -122.17)

    struct Snapshot {
        var elevation: Double
        var azimuth: Double
        var sunrise: String
        var sunset: String
        var moonPhase: Double
    }

    static func snapshot(at date: Date, latitude: Double, longitude: Double, calendar: Calendar = .current) -> Snapshot {
        let sun = solar(at: date, lat: latitude, lon: longitude, calendar: calendar)
        return Snapshot(
            elevation: round1(sun.elevation),
            azimuth: round1(sun.azimuth),
            sunrise: sun.sunrise,
            sunset: sun.sunset,
            moonPhase: round2(moonPhase(at: date))
        )
    }

    /// 0 = new, 0.5 = full. Reference new moon: 2000-01-06 18:14 UTC.
    static func moonPhase(at date: Date) -> Double {
        let jd = julianDay(date)
        let synodic = 29.530588853
        let newMoonJD = 2451550.259722
        var phase = (jd - newMoonJD) / synodic
        phase -= floor(phase)
        if phase < 0 { phase += 1 }
        return phase
    }

    private static func solar(at date: Date, lat: Double, lon: Double, calendar: Calendar) -> (elevation: Double, azimuth: Double, sunrise: String, sunset: String) {
        let tzHours = Double(calendar.timeZone.secondsFromGMT(for: date)) / 3600
        let parts = calendar.dateComponents([.hour, .minute, .second], from: date)
        let minutes = Double(parts.hour ?? 0) * 60 + Double(parts.minute ?? 0) + Double(parts.second ?? 0) / 60

        let jc = julianCentury(julianDay(date))
        let meanLong = (280.46646 + jc * (36000.76983 + jc * 0.0003032)).truncatingRemainder(dividingBy: 360)
        let meanAnom = 357.52911 + jc * (35999.05029 - 0.0001537 * jc)
        let ecc = 0.016708634 - jc * (0.000042037 + 0.0000001267 * jc)
        let mRad = rad(meanAnom)
        let center = sin(mRad) * (1.914602 - jc * (0.004817 + 0.000014 * jc))
            + sin(2 * mRad) * (0.019993 - 0.000101 * jc)
            + sin(3 * mRad) * 0.000289
        let trueLong = meanLong + center
        let omega = 125.04 - 1934.136 * jc
        let lambda = trueLong - 0.00569 - 0.00478 * sin(rad(omega))
        let seconds = 21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813))
        let meanObliq = 23 + (26 + seconds / 60) / 60
        let obliq = meanObliq + 0.00256 * cos(rad(omega))
        let decl = asin(sin(rad(obliq)) * sin(rad(lambda)))
        let y = pow(tan(rad(obliq) / 2), 2)
        let eqTime = 4 * deg(
            y * sin(2 * rad(meanLong))
                - 2 * ecc * sin(mRad)
                + 4 * ecc * y * sin(mRad) * cos(2 * rad(meanLong))
                - 0.5 * y * y * sin(4 * rad(meanLong))
                - 1.25 * ecc * ecc * sin(2 * mRad)
        )

        var trueSolar = minutes + eqTime + 4 * lon - 60 * tzHours
        trueSolar = trueSolar.truncatingRemainder(dividingBy: 1440)
        if trueSolar < 0 { trueSolar += 1440 }
        var hourAngle = trueSolar / 4 - 180
        if hourAngle < -180 { hourAngle += 360 }

        let zenith = acos(clamp(sin(rad(lat)) * sin(decl) + cos(rad(lat)) * cos(decl) * cos(rad(hourAngle)), -1, 1))
        let elevation = 90 - deg(zenith)

        let azY = sin(rad(hourAngle))
        let azX = cos(rad(hourAngle)) * sin(rad(lat)) - tan(decl) * cos(rad(lat))
        var azimuth = deg(atan2(azY, azX)) + 180
        azimuth = azimuth.truncatingRemainder(dividingBy: 360)
        if azimuth < 0 { azimuth += 360 }

        let riseSet = riseSetTimes(lat: lat, lon: lon, tzHours: tzHours, decl: decl, eqTime: eqTime)
        return (elevation, azimuth, riseSet.rise, riseSet.set)
    }

    private static func riseSetTimes(
        lat: Double, lon: Double, tzHours: Double,
        decl: Double, eqTime: Double
    ) -> (rise: String, set: String) {
        let zenith = rad(90.833)
        let cosHa = (cos(zenith) / (cos(rad(lat)) * cos(decl))) - tan(rad(lat)) * tan(decl)
        guard cosHa >= -1, cosHa <= 1 else { return ("--:--", "--:--") }
        let ha = deg(acos(cosHa))
        let riseMin = 720 - 4 * (lon + ha) - eqTime + tzHours * 60
        let setMin = 720 - 4 * (lon - ha) - eqTime + tzHours * 60
        return (clock(riseMin), clock(setMin))
    }

    private static func clock(_ minutes: Double) -> String {
        var m = minutes.truncatingRemainder(dividingBy: 1440)
        if m < 0 { m += 1440 }
        let h = Int(floor(m / 60)) % 24
        let mm = Int((m - Double(h * 60)).rounded()) % 60
        return String(format: "%02d:%02d", h, mm < 0 ? 0 : mm)
    }

    private static func julianDay(_ date: Date) -> Double {
        date.timeIntervalSince1970 / 86_400 + 2_440_587.5
    }

    private static func julianCentury(_ jd: Double) -> Double {
        (jd - 2_451_545.0) / 36_525.0
    }

    private static func rad(_ d: Double) -> Double { d * .pi / 180 }
    private static func deg(_ r: Double) -> Double { r * 180 / .pi }
    private static func clamp(_ v: Double, _ a: Double, _ b: Double) -> Double { min(max(v, a), b) }
    private static func round1(_ v: Double) -> Double { (v * 10).rounded() / 10 }
    private static func round2(_ v: Double) -> Double { (v * 100).rounded() / 100 }
}
