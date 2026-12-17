import AppKit

struct RoomLife {
    var feet = RoomWaypoint.bed.feet
    var target = RoomWaypoint.bed.feet
    var waypoint = RoomWaypoint.bed
    var pose = RoomPose.sleep
    var direction = Direction.front
    var frameIndex = 1
    var image: NSImage?
    var pauseUntil = Date()
    var visible = true
    var drawCutoff = RoomLayout.inFrontCutoff
    var presence = RoomPresence.home
    var lightsOn = false
    var monitorOn = false
    var spotId = "rug_center"
    var activityId: String?
    var emote: String?
    var curtains = "open"
    var watering = false
    var usesUnitScale = false
    var animStandHeight: CGFloat = 232
}

struct WallNote {
    var id: String
    var step: String
    var when: String
    var tip: String
}

final class RoomView: NSView, NSViewToolTipOwner {
    let layout: RoomLayout
    private let images: [String: NSImage]
    private let skyWindows: [String: NSImage]
    private let extras: [String: NSImage]
    private let emotes: [String: NSImage]
    var life = RoomLife() { didSet { needsDisplay = true } }
    var onDragWindow: ((NSPoint) -> Void)?
    var onClickMycoto: (() -> Void)?
    var onClickSummon: (() -> Void)?
    var onClickChat: (() -> Void)?
    var onClickFocus: (() -> Void)?
    var onClickWaypoint: ((RoomWaypoint) -> Void)?
    var onClickFloor: ((CGPoint) -> Void)?
    var onClickSwitch: (() -> Void)?
    var onToggleOverlay: (() -> Void)?
    var onClickNotebook: (() -> Void)?
    var onClickBookshelf: ((Bool) -> Void)?
    var onClickDesk: (() -> Void)?
    var onClickBed: (() -> Void)?
    var onTalkChoice: ((String) -> Void)?
    var onClickSkip: (() -> Void)?
    var onClickClock: (() -> Void)?
    var onClickNote: ((String?) -> Void)?
    /// This week's promises, drawn on the wall above the shelf.
    var wallNotes: [WallNote] = [] { didSet { needsDisplay = true } }
    /// Her "!": only this means she needs you.
    var alert = false { didSet { if alert != oldValue { needsDisplay = true } } }
    var celebrateUntil = Date.distantPast
    var sessionRunning = false { didSet { if sessionRunning != oldValue { needsDisplay = true } } }
    /// True when the status line is her talking (bubble), false for idle narration.
    var talking = false { didSet { if talking != oldValue { needsDisplay = true } } }
    private var noteHits: [(id: String?, rect: CGRect, tip: String)] = []
    var talkChoices: [(id: String, label: String)] = [] { didSet { needsDisplay = true } }
    var talkStyle: TalkStyle = .normal { didSet { needsDisplay = true } }
    var mailBadge = false { didSet { if mailBadge != oldValue { needsDisplay = true } } }
    var latestThought: String?
    var pomodoroText: String? { didSet { needsDisplay = true } }
    var pomodoroIsBreak = false
    var statusLine = "" { didSet { if statusLine != oldValue { needsDisplay = true } } }
    var worldNow = Date() { didSet { needsDisplay = true } }
    var sunElevation = -20.0
    var sunAzimuth = 280.0
    var moonPhase = 0.0
    var raining = false
    /// The sun sets within the hour at her location (set by the room from real sun math).
    var sunsetSoon = false
    private var atmosphere = RoomAtmosphere.sample(elevation: -20, azimuth: 280, raining: false, moonPhase: 0)

    override var isFlipped: Bool { true }

    private(set) var windowDragOffset = NSPoint.zero
    private var didDrag = false
    private var mouseDownPoint = NSPoint.zero
    private var opaqueCache: [ObjectIdentifier: CGRect] = [:]
    private var statusHit = CGRect.null
    private var statusBottom: CGFloat = 0
    private var choiceHits: [(id: String, rect: CGRect)] = []

    init(layout: RoomLayout) {
        self.layout = layout
        var loaded: [String: NSImage] = [:]
        for sprite in layout.sprites {
            let name = sprite.filename.replacingOccurrences(of: ".png", with: "")
            let url = Bundle.main.url(forResource: name, withExtension: "png", subdirectory: "room")
            if let url, let image = NSImage(contentsOf: url) {
                loaded[sprite.id] = image
            }
        }
        self.images = loaded
        var skies: [String: NSImage] = [:]
        for key in ["dawn", "day", "golden", "dusk", "night", "rain"] {
            let url = Bundle.main.url(forResource: "window_\(key)", withExtension: "png", subdirectory: "room")
            if let url, let image = NSImage(contentsOf: url) {
                skies[key] = image
            }
        }
        self.skyWindows = skies
        var extraImgs: [String: NSImage] = [:]
        var emoteImgs: [String: NSImage] = [:]
        if let urls = Bundle.main.urls(forResourcesWithExtension: "png", subdirectory: "room/sprites") {
            for url in urls {
                let name = url.deletingPathExtension().lastPathComponent
                guard let image = NSImage(contentsOf: url) else { continue }
                if name.hasPrefix("emote_") {
                    emoteImgs[String(name.dropFirst(6))] = image
                } else if name.hasPrefix("room_") {
                    extraImgs[name] = image
                }
            }
        }
        self.extras = extraImgs
        self.emotes = emoteImgs
        super.init(frame: NSRect(origin: .zero, size: NSSize(width: RoomChrome.width, height: RoomChrome.height)))
        wantsLayer = true
        layer?.backgroundColor = NSColor.clear.cgColor
    }

    required init?(coder: NSCoder) { fatalError() }

    private var scale: CGFloat { bounds.width / layout.canvas.width }

    func isNight() -> Bool { sunElevation < -4 }

    override func draw(_ dirtyRect: NSRect) {
        let s = scale
        NSGraphicsContext.current?.imageInterpolation = .none
        atmosphere = RoomAtmosphere.sample(
            elevation: sunElevation,
            azimuth: sunAzimuth,
            raining: raining,
            moonPhase: moonPhase,
            sunsetSoon: sunsetSoon
        )
        for sprite in layout.sprites where sprite.id != "window" {
            if sprite.id == "door_closed", life.presence == .away { continue }
            drawSprite(sprite, scale: s)
        }
        drawSkyWindow(scale: s)
        drawClosedCurtains(scale: s)
        if life.presence == .away { drawOpenDoor(scale: s) }
        if sessionRunning { drawClockGlow(scale: s) }
        drawClockHands(scale: s)
        drawSwitch(scale: s)
        if life.monitorOn { drawMonitorOn(scale: s) }
        drawMycoto(scale: s)
        if life.watering { drawWateringCan(scale: s) }
        drawWorldTint()
        drawSunbeam(scale: s)
        if life.lightsOn { drawLamps(scale: s) }
        drawWallStrip(scale: s)
        drawEmote(scale: s)
        drawPomodoro(scale: s)
        drawStatusLine()
        drawTalkChoices()
        drawMailBadge(scale: s)
    }

    private func drawSprite(_ sprite: RoomSprite, scale: CGFloat) {
        guard let image = images[sprite.id] else { return }
        let rect = CGRect(
            x: sprite.x * scale,
            y: sprite.y * scale,
            width: sprite.width * scale,
            height: sprite.height * scale
        )
        image.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: [
            .interpolation: NSImageInterpolation.none
        ])
    }

    private func drawMycoto(scale: CGFloat) {
        guard life.visible, let image = life.image else { return }
        let dest = mycotoRect(image: image, scale: scale)
        image.draw(in: dest, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: [
            .interpolation: NSImageInterpolation.none
        ])
    }

    private func mycotoRect(image: NSImage, scale: CGFloat) -> CGRect {
        let opaque = opaqueBounds(of: image)
        let artH = RoomLayout.mycotoArtHeight
        let bodyH: CGFloat
        if life.usesUnitScale {
            // Lying / cropped activity frames share the standing pack scale.
            bodyH = opaque.height >= 180 ? opaque.height : max(life.animStandHeight, 200)
        } else {
            // Head-only fallback sleep crops are ~185px; don't stretch those to full height.
            bodyH = max(opaque.height, 280)
        }
        let fit = artH / bodyH
        let destW = image.size.width * fit * scale
        let destH = image.size.height * fit * scale
        let feetX = life.feet.x * scale
        let feetY = life.feet.y * scale
        let imgW = max(image.size.width, 1)
        let imgH = max(image.size.height, 1)
        return CGRect(
            x: feetX - destW * (opaque.midX / imgW),
            y: feetY - destH * (opaque.maxY / imgH),
            width: destW,
            height: destH
        )
    }

    private func opaqueBounds(of image: NSImage) -> CGRect {
        let key = ObjectIdentifier(image)
        if let cached = opaqueCache[key] { return cached }
        let fallback = CGRect(origin: .zero, size: image.size)
        guard let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
              let data = cg.dataProvider?.data, let ptr = CFDataGetBytePtr(data) else {
            opaqueCache[key] = fallback
            return fallback
        }
        let bpp = max(cg.bitsPerPixel / 8, 1)
        var minX = cg.width, minY = cg.height, maxX = 0, maxY = 0
        for y in 0..<cg.height {
            for x in 0..<cg.width {
                let idx = y * cg.bytesPerRow + x * bpp
                guard idx + 3 < CFDataGetLength(data) else { continue }
                let a = bpp >= 4 ? Int(ptr[idx + 3]) : 255
                guard a > 20 else { continue }
                if x < minX { minX = x }
                if y < minY { minY = y }
                if x > maxX { maxX = x }
                if y > maxY { maxY = y }
            }
        }
        guard maxX >= minX, maxY >= minY else {
            opaqueCache[key] = fallback
            return fallback
        }
        let sx = image.size.width / CGFloat(cg.width)
        let sy = image.size.height / CGFloat(cg.height)
        let rect = CGRect(
            x: CGFloat(minX) * sx,
            y: CGFloat(minY) * sy,
            width: CGFloat(maxX - minX + 1) * sx,
            height: CGFloat(maxY - minY + 1) * sy
        )
        opaqueCache[key] = rect
        return rect
    }

    private func drawOpenDoor(scale: CGFloat) {
        guard let door = layout.sprite("door_closed") else { return }
        let rect = CGRect(
            x: door.x * scale,
            y: door.y * scale,
            width: door.width * scale,
            height: door.height * scale
        )
        if let image = extras["room_door_open"] {
            image.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: [
                .interpolation: NSImageInterpolation.none
            ])
            return
        }
        let inset = door.artRect.insetBy(dx: 28, dy: 36)
        let fallback = CGRect(
            x: (inset.minX + 10) * scale,
            y: (inset.minY + 8) * scale,
            width: (inset.width - 18) * scale,
            height: (inset.height - 20) * scale
        )
        NSColor(calibratedRed: 0.12, green: 0.11, blue: 0.16, alpha: 0.92).setFill()
        NSBezierPath(rect: fallback).fill()
    }

    private func drawClosedCurtains(scale: CGFloat) {
        guard life.curtains == "closed", let slot = layout.sprite("window") else { return }
        let rect = CGRect(
            x: slot.x * scale,
            y: slot.y * scale,
            width: slot.width * scale,
            height: slot.height * scale
        )
        if let image = extras["room_curtains_closed"] {
            image.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: [
                .interpolation: NSImageInterpolation.none
            ])
            return
        }
        NSColor(calibratedRed: 0.79, green: 0.62, blue: 0.64, alpha: 0.92).setFill()
        NSBezierPath(rect: rect).fill()
    }

    private func drawWateringCan(scale: CGFloat) {
        guard let image = extras["room_watering_can"], let plant = layout.sprite("plant") else { return }
        let w = 70 * scale
        let h = 48 * scale
        let rect = CGRect(x: (plant.x + 18) * scale, y: (plant.y + plant.height - 70) * scale, width: w, height: h)
        image.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: [
            .interpolation: NSImageInterpolation.none
        ])
    }

    private func drawEmote(scale: CGFloat) {
        let overlay: String? = Date() < celebrateUntil ? "heart" : nil
        if alert, life.visible {
            drawAlertBubble(scale: scale)
            return
        }
        guard life.visible, let id = overlay ?? life.emote, let image = emotes[id] else { return }
        let body: CGRect
        var headX: CGFloat
        var headTop: CGFloat
        if let sprite = life.image {
            body = mycotoRect(image: sprite, scale: scale)
            let crop = opaqueBounds(of: sprite)
            let imgW = max(sprite.size.width, 1)
            let imgH = max(sprite.size.height, 1)
            headX = body.minX + body.width * (crop.midX / imgW)
            headTop = body.minY + body.height * (crop.minY / imgH)
        } else {
            body = CGRect(x: life.feet.x * scale - 30, y: life.feet.y * scale - 70, width: 60, height: 70)
            headX = body.midX
            headTop = body.minY
        }
        let opaque = opaqueBounds(of: image)
        let srcW = max(opaque.width, 1)
        let srcH = max(opaque.height, 1)
        // About a chibi-head tall; keep the source aspect so notes/zzz are not squared.
        let maxArt: CGFloat = 96
        let fit = maxArt / max(srcW, srcH)
        let destW = srcW * fit * scale
        let destH = srcH * fit * scale
        let bob = 2 * scale * CGFloat(sin(Date().timeIntervalSinceReferenceDate * 3))
        let rect = CGRect(
            x: headX - destW / 2,
            y: headTop - destH - 2 * scale + bob,
            width: destW,
            height: destH
        )
        image.draw(in: rect, from: opaque, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: [
            .interpolation: NSImageInterpolation.none
        ])
    }

    /// Her "!": a small speech bubble over her head. The only thing in the room that means "she needs you".
    private func drawAlertBubble(scale: CGFloat) {
        var headX = life.feet.x * scale
        var headTop = life.feet.y * scale - 70
        if let sprite = life.image {
            let body = mycotoRect(image: sprite, scale: scale)
            let crop = opaqueBounds(of: sprite)
            headX = body.minX + body.width * (crop.midX / max(sprite.size.width, 1))
            headTop = body.minY + body.height * (crop.minY / max(sprite.size.height, 1))
        }
        let bob = 1.5 * CGFloat(sin(Date().timeIntervalSinceReferenceDate * 3))
        let box = CGRect(x: floor(headX - 8), y: floor(headTop - 22 + bob), width: 16, height: 16)
        NSGraphicsContext.current?.shouldAntialias = false
        MycotoInk.bone.setFill()
        NSBezierPath(rect: box).fill()
        NSBezierPath(rect: CGRect(x: box.midX - 2, y: box.maxY, width: 4, height: 3)).fill()
        MycotoInk.pink.setStroke()
        let edge = NSBezierPath(rect: box.insetBy(dx: 0.5, dy: 0.5))
        edge.lineWidth = 1
        edge.stroke()
        MycotoInk.ink.setFill()
        NSBezierPath(rect: CGRect(x: box.midX - 1.5, y: box.minY + 3, width: 3, height: 6)).fill()
        NSBezierPath(rect: CGRect(x: box.midX - 1.5, y: box.minY + 11, width: 3, height: 2.5)).fill()
    }

    private func switchRect(scale: CGFloat) -> CGRect {
        let r = RoomLayout.lightSwitch
        return CGRect(x: r.minX * scale, y: r.minY * scale, width: r.width * scale, height: r.height * scale)
    }

    private func drawSwitch(scale: CGFloat) {
        let plate = switchRect(scale: scale)
        NSColor(calibratedRed: 0.91, green: 0.88, blue: 0.82, alpha: 1).setFill()
        NSBezierPath(roundedRect: plate, xRadius: 2 * scale, yRadius: 2 * scale).fill()
        NSColor(calibratedRed: 0.23, green: 0.26, blue: 0.34, alpha: 0.9).setStroke()
        let border = NSBezierPath(roundedRect: plate.insetBy(dx: 0.5, dy: 0.5), xRadius: 2 * scale, yRadius: 2 * scale)
        border.lineWidth = 1
        border.stroke()
        let paddleH = plate.height * 0.38
        let paddleY = life.lightsOn ? plate.minY + plate.height * 0.12 : plate.maxY - paddleH - plate.height * 0.12
        let paddle = CGRect(x: plate.minX + plate.width * 0.22, y: paddleY, width: plate.width * 0.56, height: paddleH)
        (life.lightsOn
            ? NSColor(calibratedRed: 0.98, green: 0.93, blue: 0.62, alpha: 1)
            : NSColor(calibratedRed: 0.45, green: 0.46, blue: 0.52, alpha: 1)
        ).setFill()
        NSBezierPath(roundedRect: paddle, xRadius: 1.5, yRadius: 1.5).fill()
    }

    private func skyWindowKey() -> String {
        if raining { return "rain" }
        switch atmosphere.band {
        case .dawn: return "dawn"
        case .morning, .midday: return "day"
        case .golden: return "golden"
        case .dusk: return "dusk"
        case .night: return "night"
        }
    }

    private func drawSkyWindow(scale: CGFloat) {
        guard let slot = layout.sprite("window") else { return }
        let image = skyWindows[skyWindowKey()] ?? images["window"]
        guard let image else { return }
        let rect = CGRect(
            x: slot.x * scale,
            y: slot.y * scale,
            width: slot.width * scale,
            height: slot.height * scale
        )
        image.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: [
            .interpolation: NSImageInterpolation.none
        ])
    }

    private func drawSunbeam(scale: CGFloat) {
        guard atmosphere.sunbeam > 0.01 else { return }
        let union = RoomLayout.windowPanes.reduce(CGRect.null) { $0.union($1) }
        NSGraphicsContext.current?.saveGraphicsState()
        NSGraphicsContext.current?.cgContext.setBlendMode(.sourceAtop)
        let beam = NSBezierPath()
        beam.move(to: CGPoint(x: union.minX * scale, y: union.maxY * scale))
        beam.line(to: CGPoint(x: union.maxX * scale, y: union.maxY * scale))
        beam.line(to: CGPoint(x: (union.maxX + 120) * scale, y: RoomLayout.floorY * scale))
        beam.line(to: CGPoint(x: (union.minX + 50) * scale, y: RoomLayout.floorY * scale))
        beam.close()
        NSColor(calibratedRed: 1, green: 0.94, blue: 0.78, alpha: atmosphere.sunbeam).setFill()
        beam.fill()
        NSGraphicsContext.current?.restoreGraphicsState()
    }

    private func drawClockHands(scale: CGFloat) {
        let center = CGPoint(
            x: RoomLayout.clockFaceCenter.x * scale,
            y: RoomLayout.clockFaceCenter.y * scale
        )
        let cal = Calendar.current
        let hour = cal.component(.hour, from: worldNow)
        let minute = cal.component(.minute, from: worldNow)
        let hourAngle = (Double(hour % 12) + Double(minute) / 60) * .pi / 6
        let minuteAngle = Double(minute) * .pi / 30
        NSGraphicsContext.current?.saveGraphicsState()
        NSGraphicsContext.current?.shouldAntialias = false
        NSColor(calibratedRed: 0.93, green: 0.88, blue: 0.78, alpha: 1).setFill()
        let faceR = RoomLayout.clockFaceRadius * scale
        NSBezierPath(ovalIn: CGRect(x: center.x - faceR, y: center.y - faceR, width: faceR * 2, height: faceR * 2)).fill()
        NSColor(calibratedRed: 0.18, green: 0.2, blue: 0.32, alpha: 1).setStroke()
        drawHand(from: center, angle: hourAngle, length: 26 * scale, width: max(3.5, 16 * scale))
        drawHand(from: center, angle: minuteAngle, length: 38 * scale, width: max(2.5, 11 * scale))
        NSColor(calibratedRed: 0.18, green: 0.2, blue: 0.32, alpha: 1).setFill()
        let hub: CGFloat = max(3, 8 * scale)
        NSBezierPath(rect: CGRect(x: center.x - hub / 2, y: center.y - hub / 2, width: hub, height: hub)).fill()
        NSGraphicsContext.current?.restoreGraphicsState()
    }

    /// Angle 0 = 12 o'clock, clockwise. View is flipped (y down).
    private func drawHand(from center: CGPoint, angle: Double, length: CGFloat, width: CGFloat) {
        let end = CGPoint(
            x: center.x + length * CGFloat(sin(angle)),
            y: center.y - length * CGFloat(cos(angle))
        )
        let path = NSBezierPath()
        path.move(to: center)
        path.line(to: end)
        path.lineWidth = width
        path.lineCapStyle = .square
        path.stroke()
    }

    private func drawWorldTint() {
        let strength = atmosphere.tintStrength
        guard strength > 0.01 else { return }
        NSGraphicsContext.current?.saveGraphicsState()
        let shade = atmosphere.tint.withAlphaComponent(min(0.78, strength))
        shade.setFill()
        bounds.fill(using: .sourceAtop)
        NSGraphicsContext.current?.restoreGraphicsState()
    }

    private func drawLamps(scale: CGFloat) {
        if let pendant = layout.sprite("pendant") {
            let openingY = (pendant.y + 236) * scale
            let bulb = CGPoint(
                x: (pendant.x + 71) * scale,
                y: (pendant.y + 244) * scale
            )
            drawClippedGlow(
                at: bulb,
                radius: 58 * scale,
                color: NSColor(calibratedRed: 1, green: 0.92, blue: 0.7, alpha: 1),
                below: openingY
            )
        }
        if let lamp = layout.sprite("desk_lamp") {
            let openingY = (lamp.y + 51) * scale
            let bulb = CGPoint(
                x: (lamp.x + 32) * scale,
                y: (lamp.y + 68) * scale
            )
            drawClippedGlow(
                at: bulb,
                radius: 42 * scale,
                color: NSColor(calibratedRed: 1, green: 0.88, blue: 0.55, alpha: 1),
                below: openingY
            )
        }
    }

    private func drawMonitorOn(scale: CGFloat) {
        guard let monitor = layout.sprite("monitor") else { return }
        let screen = CGRect(
            x: (monitor.x + 22) * scale,
            y: (monitor.y + 14) * scale,
            width: (monitor.width - 40) * scale,
            height: (monitor.height - 38) * scale
        )
        NSColor(calibratedRed: 0.55, green: 0.82, blue: 1, alpha: 0.88).setFill()
        NSBezierPath(roundedRect: screen, xRadius: 3 * scale, yRadius: 3 * scale).fill()
        NSGraphicsContext.current?.saveGraphicsState()
        NSGraphicsContext.current?.cgContext.setBlendMode(.sourceAtop)
        drawSteppedGlow(
            at: CGPoint(x: screen.midX, y: screen.midY),
            radius: 42 * scale,
            color: NSColor(calibratedRed: 0.6, green: 0.85, blue: 1, alpha: 1)
        )
        NSGraphicsContext.current?.restoreGraphicsState()
        drawSprite(monitor, scale: scale)
        NSColor(calibratedRed: 0.55, green: 0.82, blue: 1, alpha: 0.88).setFill()
        NSBezierPath(roundedRect: screen, xRadius: 3 * scale, yRadius: 3 * scale).fill()
    }

    private func drawClippedGlow(at center: CGPoint, radius: CGFloat, color: NSColor, below openingY: CGFloat) {
        NSGraphicsContext.current?.saveGraphicsState()
        NSGraphicsContext.current?.cgContext.setBlendMode(.sourceAtop)
        let clip = CGRect(x: 0, y: openingY, width: bounds.width, height: max(0, bounds.height - openingY))
        NSBezierPath(rect: clip).addClip()
        drawSteppedGlow(at: center, radius: radius, color: color)
        NSGraphicsContext.current?.restoreGraphicsState()
    }

    private func drawSteppedGlow(at center: CGPoint, radius: CGFloat, color: NSColor) {
        for step in [0.25, 0.45, 0.7, 1.0].reversed() {
            let a = color.alphaComponent * (1.15 - step)
            color.withAlphaComponent(max(0.04, a * 0.55)).setFill()
            let r = radius * step
            NSBezierPath(ovalIn: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2)).fill()
        }
    }

    private func drawPomodoro(scale: CGFloat) {
        guard let text = pomodoroText, life.visible else { return }
        let sprite = life.image
        let body = sprite.map { mycotoRect(image: $0, scale: scale) }
            ?? CGRect(x: life.feet.x * scale - 30, y: life.feet.y * scale - 70, width: 60, height: 70)
        let bubble = CGRect(x: body.midX - 52, y: max(6, body.minY - 40), width: 104, height: 32)
        let fill = pomodoroIsBreak
            ? NSColor(calibratedRed: 0.98, green: 0.90, blue: 0.89, alpha: 0.97)
            : NSColor(calibratedWhite: 1, alpha: 0.97)
        let stroke = pomodoroIsBreak
            ? NSColor(calibratedRed: 0.88, green: 0.61, blue: 0.59, alpha: 0.95)
            : NSColor(calibratedRed: 0.61, green: 0.65, blue: 0.82, alpha: 0.95)
        let path = NSBezierPath(roundedRect: bubble, xRadius: bubble.height / 2, yRadius: bubble.height / 2)
        fill.setFill()
        path.fill()
        stroke.setStroke()
        path.lineWidth = 1.5
        path.stroke()
        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = .center
        let font = NSFont.monospacedDigitSystemFont(ofSize: 16, weight: .medium)
        let ink = NSColor(calibratedRed: 0.16, green: 0.17, blue: 0.23, alpha: 1)
        let attr = NSAttributedString(string: text, attributes: [
            .font: font,
            .foregroundColor: ink,
            .paragraphStyle: paragraph,
            .kern: 0.6
        ])
        let size = attr.size()
        attr.draw(in: CGRect(x: bubble.minX, y: bubble.midY - size.height / 2, width: bubble.width, height: size.height))
    }

    private func drawStatusLine() {
        let text = statusLine.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else {
            statusHit = .null
            statusBottom = RoomChrome.roomHeight + 4
            return
        }
        let width = bounds.width - 32
        let measured = PixelType.size(text, maxWidth: width, pointSize: 5)
        let reserved: CGFloat = talkChoices.isEmpty ? 8 : (choiceRows() > 1 ? 48 : 26)
        let height = min(measured.height, RoomChrome.statusHeight - reserved)
        let box = CGRect(x: 16, y: RoomChrome.roomHeight + 2, width: width, height: height)
        if talking {
            // Her talk sits in a bubble so it never blends with the idle narration.
            let bubble = box.insetBy(dx: -8, dy: -3)
            NSGraphicsContext.current?.shouldAntialias = false
            MycotoInk.bone.withAlphaComponent(0.96).setFill()
            NSBezierPath(rect: bubble).fill()
            MycotoInk.pink.setStroke()
            let edge = NSBezierPath(rect: bubble.insetBy(dx: 0.5, dy: 0.5))
            edge.lineWidth = 1
            edge.stroke()
        }
        NSGraphicsContext.saveGraphicsState()
        NSBezierPath(rect: box).addClip()
        PixelType.draw(text, in: box, color: talking ? MycotoInk.ink : NSColor(calibratedWhite: 1, alpha: 0.78), pointSize: 5, align: .center, vertical: .top)
        NSGraphicsContext.restoreGraphicsState()
        statusHit = box
        statusBottom = box.maxY
    }

    private func choiceWidths() -> [CGFloat] {
        talkChoices.map { max(36, PixelType.size($0.label, maxWidth: 160, pointSize: 5).width + 20) }
    }

    /// Chips wrap into rows that fit the room's width.
    private func choiceLayout() -> [[Int]] {
        let widths = choiceWidths()
        let limit = bounds.width - 16
        var rows: [[Int]] = [[]]
        var rowW: CGFloat = 0
        for (i, w) in widths.enumerated() {
            if !rows[rows.count - 1].isEmpty, rowW + 6 + w > limit {
                rows.append([])
                rowW = 0
            }
            rowW += (rows[rows.count - 1].isEmpty ? 0 : 6) + w
            rows[rows.count - 1].append(i)
        }
        return rows
    }

    private func choiceRows() -> Int { talkChoices.isEmpty ? 0 : choiceLayout().count }

    private func drawTalkChoices() {
        choiceHits = []
        guard !talkChoices.isEmpty else { return }
        NSGraphicsContext.current?.shouldAntialias = false
        let boxH: CGFloat = 16
        let gap: CGFloat = 6
        let widths = choiceWidths()
        var placed: [(Int, CGRect)] = []
        for (r, row) in choiceLayout().enumerated() {
            let total = row.map { widths[$0] }.reduce(0, +) + gap * CGFloat(max(row.count - 1, 0))
            var x = floor((bounds.width - total) / 2)
            let y = floor(statusBottom + 6 + CGFloat(r) * (boxH + 5))
            for i in row {
                placed.append((i, CGRect(x: x, y: y, width: floor(widths[i]), height: boxH)))
                x += widths[i] + gap
            }
        }
        for (i, box) in placed {
            let choice = talkChoices[i]
            MycotoInk.navy.setFill()
            NSBezierPath(rect: box).fill()
            MycotoInk.bone.setStroke()
            let border = NSBezierPath(rect: box.insetBy(dx: 0.5, dy: 0.5))
            border.lineWidth = 1
            border.stroke()
            PixelType.draw(
                choice.label,
                in: box,
                color: MycotoInk.bone,
                pointSize: 5,
                vertical: .center
            )
            choiceHits.append((choice.id, box.insetBy(dx: -2, dy: -2)))
        }
    }

    /// The wall above the shelf, top-right corner, in art coordinates.
    private static let stripArt = CGRect(x: 1158, y: 14, width: 604, height: 236)

    private func drawWallStrip(scale: CGFloat) {
        let previous = noteHits.map(\.rect)
        noteHits = []
        let area = CGRect(x: Self.stripArt.minX * scale, y: Self.stripArt.minY * scale,
                          width: Self.stripArt.width * scale, height: Self.stripArt.height * scale)
        NSGraphicsContext.current?.shouldAntialias = false
        let paper = NSColor(calibratedRed: 0.96, green: 0.94, blue: 0.93, alpha: 0.9)
        let header = CGRect(x: area.minX, y: area.minY, width: area.width, height: 11)
        // A strip of paper pinned to the wall.
        paper.setFill()
        NSBezierPath(rect: header).fill()
        MycotoInk.heart.setFill()
        NSBezierPath(rect: CGRect(x: header.midX - 2, y: header.minY - 1, width: 4, height: 4)).fill()
        PixelType.draw("this week", in: header.insetBy(dx: 4, dy: 0), color: MycotoInk.ink, pointSize: 4, align: .left, vertical: .center)
        let count = "\(wallNotes.count)/3"
        PixelType.draw(count, in: header.insetBy(dx: 4, dy: 0), color: MycotoInk.ink.withAlphaComponent(0.6), pointSize: 4, align: .right, vertical: .center)

        let rowH: CGFloat = 13
        var y = header.maxY + 3
        let rows: [WallNote] = wallNotes.isEmpty ? [WallNote(id: "", step: "+ a tiny step", when: "", tip: "Make a promise: open the corkboard")] : Array(wallNotes.prefix(3))
        for note in rows {
            let rect = CGRect(x: area.minX + 2, y: y, width: area.width - 4, height: rowH)
            (note.id.isEmpty ? paper.withAlphaComponent(0.55) : Ink.note.withAlphaComponent(0.95)).setFill()
            NSBezierPath(rect: rect).fill()
            Ink.noteEdge.setFill()
            NSBezierPath(rect: CGRect(x: rect.minX, y: rect.minY, width: 2, height: rect.height)).fill()
            let whenW: CGFloat = note.when.isEmpty ? 0 : 30
            PixelType.draw(fit(note.step, width: rect.width - whenW - 10), in: CGRect(x: rect.minX + 5, y: rect.minY, width: rect.width - whenW - 8, height: rect.height),
                           color: MycotoInk.ink, pointSize: 5, align: .left, vertical: .center)
            if !note.when.isEmpty {
                PixelType.draw(note.when, in: CGRect(x: rect.maxX - whenW - 3, y: rect.minY, width: whenW, height: rect.height),
                               color: MycotoInk.ink.withAlphaComponent(0.65), pointSize: 4, align: .right, vertical: .center)
            }
            noteHits.append((note.id.isEmpty ? nil : note.id, rect, note.tip))
            y += rowH + 3
            if y + rowH > area.maxY { break }
        }
        if noteHits.map(\.rect) != previous {
            DispatchQueue.main.async { [weak self] in self?.refreshTips() }
        }
    }

    /// Truncate so the pixel text stays on one line.
    private func fit(_ text: String, width: CGFloat) -> String {
        let oneLine = PixelType.size("M", maxWidth: 400, pointSize: 5).height
        if PixelType.size(text, maxWidth: width, pointSize: 5).height <= oneLine { return text }
        var cut = text
        while cut.count > 1 {
            cut.removeLast()
            let candidate = cut.trimmingCharacters(in: .whitespaces) + "…"
            if PixelType.size(candidate, maxWidth: width, pointSize: 5).height <= oneLine { return candidate }
        }
        return cut
    }

    private func drawClockGlow(scale: CGFloat) {
        guard let clock = layout.sprite("clock") else { return }
        let center = CGPoint(x: (clock.x + clock.width / 2) * scale, y: (clock.y + clock.height * 0.45) * scale)
        let pulse = 0.5 + 0.5 * sin(Date().timeIntervalSinceReferenceDate * 2)
        drawSteppedGlow(at: center, radius: 22 + 3 * CGFloat(pulse), color: NSColor(calibratedRed: 1, green: 0.86, blue: 0.62, alpha: 0.28))
    }

    private func refreshTips() {
        removeAllToolTips()
        for hit in noteHits { addToolTip(hit.rect, owner: self, userData: nil) }
    }

    func view(_ view: NSView, stringForToolTip tag: NSView.ToolTipTag, point: NSPoint, userData data: UnsafeMutableRawPointer?) -> String {
        noteHits.first { $0.rect.contains(point) }?.tip ?? ""
    }

    private func drawMailBadge(scale: CGFloat) {
        guard mailBadge, let mail = layout.sprite("mail_slot_with_letter") else { return }
        let rect = CGRect(x: mail.x * scale, y: mail.y * scale, width: mail.width * scale, height: mail.height * scale)
        let dot = CGRect(x: rect.maxX - 11, y: rect.minY + 4, width: 10, height: 10)
        NSColor(calibratedRed: 0.86, green: 0.22, blue: 0.24, alpha: 1).setFill()
        NSBezierPath(ovalIn: dot).fill()
        NSColor(calibratedWhite: 1, alpha: 0.9).setStroke()
        let ring = NSBezierPath(ovalIn: dot.insetBy(dx: 0.6, dy: 0.6))
        ring.lineWidth = 1
        ring.stroke()
    }

    func opaqueAt(_ point: NSPoint) -> Bool {
        if mycotoContains(point) { return true }
        if switchRect(scale: scale).insetBy(dx: -4, dy: -4).contains(point) { return true }
        if statusHit.insetBy(dx: -6, dy: -4).contains(point) { return true }
        if choiceHits.contains(where: { $0.rect.contains(point) }) { return true }
        if noteHits.contains(where: { $0.rect.contains(point) }) { return true }
        if mailBadge, let mail = layout.sprite("mail_slot_with_letter") {
            let rect = CGRect(x: mail.x * scale, y: mail.y * scale, width: mail.width * scale, height: mail.height * scale)
            if rect.insetBy(dx: -4, dy: -4).contains(point) { return true }
        }
        return spriteAt(point) != nil
    }

    func mycotoContains(_ point: NSPoint) -> Bool {
        guard life.visible, let image = life.image else { return false }
        let rect = mycotoRect(image: image, scale: scale)
        return rect.insetBy(dx: -4, dy: -4).contains(point)
    }

    private func spriteAt(_ point: NSPoint) -> RoomSprite? {
        let art = CGPoint(x: point.x / scale, y: point.y / scale)
        for sprite in layout.sprites.reversed() {
            guard sprite.artRect.contains(art), let image = images[sprite.id] else { continue }
            let local = CGPoint(x: art.x - sprite.x, y: art.y - sprite.y)
            if alpha(of: image, at: local, size: sprite.artRect.size) > 0.08 {
                return sprite
            }
        }
        return nil
    }

    private func alpha(of image: NSImage, at artPoint: CGPoint, size: CGSize) -> CGFloat {
        guard size.width > 0, size.height > 0 else { return 0 }
        guard let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return 1 }
        let px = Int((artPoint.x / size.width) * CGFloat(cg.width))
        let py = Int((artPoint.y / size.height) * CGFloat(cg.height))
        guard px >= 0, py >= 0, px < cg.width, py < cg.height else { return 0 }
        guard let data = cg.dataProvider?.data, let ptr = CFDataGetBytePtr(data) else { return 1 }
        let bpp = max(cg.bitsPerPixel / 8, 1)
        let idx = py * cg.bytesPerRow + px * bpp
        if idx < 0 || idx >= CFDataGetLength(data) { return 0 }
        if bpp >= 4 { return CGFloat(ptr[idx + 3]) / 255 }
        return 1
    }

    override func mouseDown(with event: NSEvent) {
        didDrag = false
        mouseDownPoint = event.locationInWindow
        windowDragOffset = event.locationInWindow
    }

    override func mouseDragged(with event: NSEvent) {
        let loc = event.locationInWindow
        if hypot(loc.x - mouseDownPoint.x, loc.y - mouseDownPoint.y) < 4 { return }
        didDrag = true
        onDragWindow?(NSEvent.mouseLocation)
    }

    override func mouseUp(with event: NSEvent) {
        if didDrag { return }
        let point = convert(event.locationInWindow, from: nil)
        let option = event.modifierFlags.contains(.option)
        if option, event.modifierFlags.contains(.shift) {
            onToggleOverlay?()
            return
        }
        if option, spriteAt(point)?.id == "clock" {
            onToggleOverlay?()
            return
        }
        if let hit = choiceHits.first(where: { $0.rect.contains(point) }) {
            onTalkChoice?(hit.id)
            return
        }
        if let note = noteHits.first(where: { $0.rect.contains(point) }) {
            onClickNote?(note.id)
            return
        }
        if statusHit.insetBy(dx: -6, dy: -4).contains(point) {
            onClickMycoto?()
            return
        }
        if mycotoContains(point) {
            onClickMycoto?()
            return
        }
        if switchRect(scale: scale).insetBy(dx: -6, dy: -6).contains(point) {
            onClickSwitch?()
            return
        }
        if let sprite = spriteAt(point) {
            if sprite.id == "door_closed" {
                onClickSummon?()
                return
            }
            if sprite.id == "mail_slot_with_letter" {
                onClickChat?()
                return
            }
            if sprite.id == "clock" {
                onClickClock?()
                return
            }
            if sprite.id == "monitor" || sprite.id == "notebook" {
                onClickDesk?()
                return
            }
            if sprite.id == "bookshelf" {
                onClickBookshelf?(option)
                return
            }
            if sprite.id == "desk" || sprite.id == "stool" || sprite.id == "mug" {
                onClickDesk?()
                return
            }
            if sprite.id == "bed" {
                onClickBed?()
                return
            }
            if let waypoint = RoomWaypoint.fromSprite(sprite.id) {
                onClickWaypoint?(waypoint)
                return
            }
        }
        let art = CGPoint(x: point.x / scale, y: RoomLayout.floorY)
        if point.y < RoomChrome.roomHeight, bounds.contains(point) { onClickFloor?(art) }
    }

    override func resetCursorRects() {
        addCursorRect(bounds, cursor: .openHand)
    }
}
