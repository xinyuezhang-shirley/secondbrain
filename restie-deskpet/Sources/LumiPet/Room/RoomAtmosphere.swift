import AppKit

enum SkyBand: String {
    case dawn, morning, midday, golden, dusk, night
}

struct RoomAtmosphere {
    let band: SkyBand
    let sky: NSColor
    let tint: NSColor
    let tintStrength: CGFloat
    let sunbeam: CGFloat
    let windowGlow: CGFloat

    /// `sunsetSoon`: the sun will be below the horizon within the hour (from the real location and date).
    static func sample(elevation: Double, azimuth: Double, raining: Bool, moonPhase: Double, sunsetSoon: Bool = false) -> RoomAtmosphere {
        let band = band(elevation: elevation, azimuth: azimuth, sunsetSoon: sunsetSoon)
        var sky = skyColor(band)
        if raining { sky = blend(sky, hex(0x7a, 0x84, 0x90), 0.65) }
        let (tint, strength) = tint(elevation: elevation)
        var beam: CGFloat = 0
        if !raining, elevation > 0 {
            beam = CGFloat(min(0.18, max(0, elevation / 50) * 0.18))
            if band == .golden { beam = min(0.18, beam + 0.04) }
        } else if !raining, elevation < -6, moonPhase > 0.35, moonPhase < 0.65 {
            beam = 0.06
        }
        let windowGlow: CGFloat = raining ? 0.04 : (elevation > 0 ? 0.12 + beam : (elevation > -8 ? 0.08 : 0.03))
        return RoomAtmosphere(band: band, sky: sky, tint: tint, tintStrength: strength, sunbeam: beam, windowGlow: windowGlow)
    }

    static func band(elevation: Double, azimuth: Double, sunsetSoon: Bool = false) -> SkyBand {
        if elevation < -12 { return .night }
        if elevation < -4 { return .dusk }
        if azimuth < 180 {
            if elevation < 8 { return .dawn }
            return elevation < 40 ? .morning : .midday
        }
        // Afternoon stays a day sky. The sunset window starts at most an hour before the sun
        // actually sets here, and holds through the afterglow until it's properly dusk.
        if sunsetSoon || elevation < 0 { return .golden }
        return elevation < 40 ? .morning : .midday
    }

    static func skyColor(_ band: SkyBand) -> NSColor {
        switch band {
        case .dawn: return hex(0xe8, 0xc4, 0xd4)
        case .morning, .midday: return hex(0xb8, 0xd4, 0xea)
        case .golden: return hex(0xf0, 0xb0, 0x7a)
        case .dusk: return hex(0x3d, 0x3a, 0x6e)
        case .night: return hex(0x1a, 0x1c, 0x32)
        }
    }

    static func tint(elevation: Double) -> (NSColor, CGFloat) {
        if elevation >= 25 { return (NSColor.white, 0) }
        if elevation >= 8 {
            let t = CGFloat((25 - elevation) / 17)
            return (hex(0xff, 0xf4, 0xe0), 0.06 * t)
        }
        if elevation >= 0 {
            let t = CGFloat((8 - elevation) / 8)
            return (hex(0xff, 0xd9, 0xa0), 0.08 + 0.14 * t)
        }
        if elevation >= -8 {
            let t = CGFloat((-elevation) / 8)
            return (blend(hex(0xff, 0xd9, 0xa0), hex(0x6a, 0x66, 0xb0), t), 0.22 + 0.18 * t)
        }
        if elevation >= -18 {
            let t = CGFloat((-8 - elevation) / 10)
            return (blend(hex(0x6a, 0x66, 0xb0), hex(0x1f, 0x24, 0x40), t), 0.4 + 0.18 * t)
        }
        return (hex(0x1f, 0x24, 0x40), 0.62)
    }

    private static func hex(_ r: Int, _ g: Int, _ b: Int) -> NSColor {
        NSColor(calibratedRed: CGFloat(r) / 255, green: CGFloat(g) / 255, blue: CGFloat(b) / 255, alpha: 1)
    }

    private static func blend(_ a: NSColor, _ b: NSColor, _ t: CGFloat) -> NSColor {
        let t = min(1, max(0, t))
        var ar: CGFloat = 0, ag: CGFloat = 0, ab: CGFloat = 0, aa: CGFloat = 0
        var br: CGFloat = 0, bg: CGFloat = 0, bb: CGFloat = 0, ba: CGFloat = 0
        a.usingColorSpace(.genericRGB)?.getRed(&ar, green: &ag, blue: &ab, alpha: &aa)
        b.usingColorSpace(.genericRGB)?.getRed(&br, green: &bg, blue: &bb, alpha: &ba)
        return NSColor(
            calibratedRed: ar + (br - ar) * t,
            green: ag + (bg - ag) * t,
            blue: ab + (bb - ab) * t,
            alpha: 1
        )
    }
}
