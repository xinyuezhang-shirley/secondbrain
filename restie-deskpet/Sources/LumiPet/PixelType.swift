import AppKit

enum PixelType {
    enum Vertical {
        case top, center, bottom
    }

    static func font(pointSize: CGFloat, bold: Bool) -> NSFont {
        (bold ? NSFont(name: "Menlo-Bold", size: pointSize) : NSFont(name: "Menlo", size: pointSize))
            ?? NSFont.monospacedSystemFont(ofSize: pointSize, weight: bold ? .bold : .regular)
    }

    static func size(
        _ text: String,
        maxWidth: CGFloat,
        pointSize: CGFloat = 5,
        bold: Bool = true
    ) -> CGSize {
        let wrap = max(8, floor(maxWidth / 2))
        let bounds = attributed(text, color: .white, pointSize: pointSize, align: .left, bold: bold)
            .boundingRect(
                with: NSSize(width: wrap - 2, height: .greatestFiniteMagnitude),
                options: [.usesLineFragmentOrigin, .usesFontLeading]
            )
        return CGSize(width: ceil(bounds.width + 2) * 2, height: ceil(bounds.height + 2) * 2)
    }

    static func draw(
        _ text: String,
        in rect: CGRect,
        color: NSColor,
        pointSize: CGFloat = 5,
        align: NSTextAlignment = .center,
        bold: Bool = true,
        vertical: Vertical = .center
    ) {
        let wrap = max(8, floor(rect.width / 2))
        let attributed = attributed(text, color: color, pointSize: pointSize, align: align, bold: bold)
        let textBounds = attributed.boundingRect(
            with: NSSize(width: wrap - 2, height: .greatestFiniteMagnitude),
            options: [.usesLineFragmentOrigin, .usesFontLeading]
        )
        let inner = CGSize(width: wrap, height: max(8, ceil(textBounds.height) + 2))
        let image = NSImage(size: inner, flipped: true) { box in
            NSGraphicsContext.current?.shouldAntialias = false
            NSGraphicsContext.current?.imageInterpolation = .none
            NSGraphicsContext.current?.cgContext.setShouldSmoothFonts(false)
            attributed.draw(with: box.insetBy(dx: 1, dy: 1), options: [.usesLineFragmentOrigin], context: nil)
            return true
        }
        let destSize = CGSize(width: inner.width * 2, height: inner.height * 2)
        let x: CGFloat
        switch align {
        case .right: x = rect.maxX - destSize.width
        case .center, .natural, .justified: x = rect.minX + floor((rect.width - destSize.width) / 2)
        default: x = rect.minX
        }
        let y: CGFloat
        switch vertical {
        case .top: y = rect.minY
        case .bottom: y = rect.maxY - destSize.height
        case .center: y = rect.minY + floor((rect.height - destSize.height) / 2)
        }
        image.draw(
            in: CGRect(x: x, y: y, width: destSize.width, height: destSize.height),
            from: .zero,
            operation: .sourceOver,
            fraction: 1,
            respectFlipped: true,
            hints: [.interpolation: NSImageInterpolation.none]
        )
    }

    private static func attributed(
        _ text: String,
        color: NSColor,
        pointSize: CGFloat,
        align: NSTextAlignment,
        bold: Bool
    ) -> NSAttributedString {
        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = align
        paragraph.lineBreakMode = .byWordWrapping
        paragraph.minimumLineHeight = pointSize + 2
        paragraph.maximumLineHeight = pointSize + 2
        return NSAttributedString(string: text, attributes: [
            .font: font(pointSize: pointSize, bold: bold),
            .foregroundColor: color,
            .paragraphStyle: paragraph,
            .kern: 0.15
        ])
    }
}

enum MycotoInk {
    static let navy = NSColor(calibratedRed: 0.11, green: 0.12, blue: 0.18, alpha: 1)
    static let screen = NSColor(calibratedRed: 0.16, green: 0.18, blue: 0.28, alpha: 1)
    static let shelf = NSColor(calibratedRed: 0.42, green: 0.48, blue: 0.61, alpha: 1)
    static let bone = NSColor(calibratedRed: 0.96, green: 0.94, blue: 0.93, alpha: 1)
    static let pink = NSColor(calibratedRed: 0.79, green: 0.62, blue: 0.64, alpha: 1)
    static let heart = NSColor(calibratedRed: 0.79, green: 0.56, blue: 0.59, alpha: 1)
    static let ink = NSColor(calibratedRed: 0.18, green: 0.16, blue: 0.22, alpha: 1)
    static let mute = NSColor(calibratedRed: 0.70, green: 0.72, blue: 0.78, alpha: 1)
}

enum MycotoVoice {
    /// Full system prompt: who she is, everything she knows, and what this lane is for.
    static func system(lane: ChatLane) -> String {
        """
        \(MycotoCharacter.bible)

        \(laneNote(lane))

        WHAT YOU KNOW RIGHT NOW (use it; never ask for what's already here):
        \(MycotoCharacter.context())
        """
    }

    /// Short version for workers that ignore "system". Must stay under the 1500-char history cap.
    static func primer(lane: ChatLane) -> String {
        let hobbies = HobbyBook.shared.hobbies.prefix(4).map(\.name).joined(separator: ", ")
        let skip = SkipBoard.shared.notice.map { "You'd skip \($0.title) today: \($0.reason)" } ?? ""
        let lessons = MycotoMind.shared.insights().prefix(2).joined(separator: " ")
        let text = """
        You are Mycoto, Shirley's pixel roommate, not her assistant and not her. Warm, dry, a bit dramatic about tiny things, opinionated, teases gently. You took up her hobbies (\(hobbies)) as your own little projects and you go on small trips and bring back souvenirs. 1-4 short, clear sentences, lowercase ok; clear first, cute second. "I" is you, "you" is Shirley; never call yourself "she". Answer her question in your first sentence; if she seems confused, say it again more simply. Say something of your own first; most replies have no question. Never re-ask what you know. No therapy-speak, no pep talk, never say you're an AI.
        \(laneNote(lane))
        \(skip) \(lessons)
        """
        return String(text.prefix(1450))
    }

    private static func laneNote(_ lane: ChatLane) -> String {
        switch lane {
        case .obstacles:
            return """
            THIS CHAT: she wants help thinking something through ("alt-you"). Try it on as your own: "I get that too, when I…" then your honest guess about what's really going on. Lean on what you've learned about her. If she agrees, stop guessing and offer exactly one tiny next move. If she has too much on her plate, name what to skip.
            """
        case .track:
            return """
            THIS CHAT: she's handing you projects, tasks, next steps, or where she left off. The app saves them; you confirm in a few words and react like a roommate. If she asks what to skip or what to do first, answer from her list, concretely, with one reason. If she's choosing between options, pick one and say why.
            """
        case .about:
            return """
            THIS CHAT: she's asking about you. Talk about your own projects, trips, souvenirs, the plant. Be specific and a little funny. You can ask about her day once, only if it's natural.
            """
        }
    }

    static func wrap(_ message: String, lane: ChatLane) -> String {
        message
    }

    static func wrapAgreement(_ message: String, lastGuess: String) -> String {
        """
        \(message)

        (she agreed with your last guess: "\(String(lastGuess.prefix(240)))". close the loop: no new guess, no question. say you'll keep it in mind, then one tiny next move or one thing she can skip because of it.)
        """
    }
}
