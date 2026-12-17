import AppKit

struct RoomSprite: Decodable {
    let id: String
    let file: String
    let x: CGFloat
    let y: CGFloat
    let width: CGFloat
    let height: CGFloat
    let zIndex: Int

    enum CodingKeys: String, CodingKey {
        case id, file, x, y, width, height
        case zIndex = "z_index"
    }

    var filename: String { (file as NSString).lastPathComponent }

    var artRect: CGRect { CGRect(x: x, y: y, width: width, height: height) }
}

struct RoomLayout: Decodable {
    struct Canvas: Decodable {
        let width: CGFloat
        let height: CGFloat
    }

    let canvas: Canvas
    let sprites: [RoomSprite]

    static let artWidth: CGFloat = 1774
    static let artHeight: CGFloat = 887
    /// Door is 420 tall in the pack (the brief said 425). 58% of 425 ≈ 245.
    static let mycotoArtHeight: CGFloat = 245
    static let floorY: CGFloat = 758
    /// Standing on the mattress, in front of the pillow. Walk targets stay on the floor.
    static let bedSleep = CGPoint(x: 230, y: 640)
    /// Anything with z >= this draws on top of Mycoto. 17 is past the door (16),
    /// so she stands in front of plant, bookshelf, stool, and bed.
    static let inFrontCutoff = 17
    /// Wall plate by the door (art space, top-left origin).
    static let lightSwitch = CGRect(x: 1498, y: 478, width: 38, height: 62)
    /// Inner glass panes of `window.png` (art space). Sky draws here so curtains stay in front.
    static let windowPanes: [CGRect] = [
        CGRect(x: 258, y: 262, width: 56, height: 63),
        CGRect(x: 337, y: 262, width: 59, height: 63),
        CGRect(x: 258, y: 348, width: 56, height: 62),
        CGRect(x: 337, y: 348, width: 59, height: 62)
    ]
    /// Cream clock face center in art space (sprite origin + face centroid).
    static let clockFaceCenter = CGPoint(x: 953.5, y: 260.5)
    static let clockFaceRadius: CGFloat = 48

    static func load() -> RoomLayout {
        let url = Bundle.main.url(forResource: "layout", withExtension: "json", subdirectory: "room")
            ?? URL(fileURLWithPath: "Sources/LumiPet/Resources/room/layout.json")
        let data = try! Data(contentsOf: url)
        let decoded = try! JSONDecoder().decode(RoomLayout.self, from: data)
        return RoomLayout(
            canvas: decoded.canvas,
            sprites: decoded.sprites.sorted { $0.zIndex < $1.zIndex }
        )
    }

    func sprite(_ id: String) -> RoomSprite? {
        sprites.first { $0.id == id }
    }
}

enum RoomWaypoint: String, CaseIterable {
    case bed, plant, desk, bookshelf, door, rug

    /// Feet in art space (top-left origin). Bed and desk sit *on* the furniture,
    /// not on the floor in front of it.
    var feet: CGPoint {
        switch self {
        case .bed: return CGPoint(x: 230, y: RoomLayout.floorY)
        case .plant: return CGPoint(x: 395, y: RoomLayout.floorY)
        case .desk: return CGPoint(x: 948, y: 660)
        case .bookshelf: return CGPoint(x: 1185, y: RoomLayout.floorY)
        case .door: return CGPoint(x: 1472, y: RoomLayout.floorY)
        case .rug: return CGPoint(x: 1080, y: 772)
        }
    }

    static func fromSprite(_ id: String) -> RoomWaypoint? {
        switch id {
        case "bed": return .bed
        case "plant": return .plant
        case "desk", "stool", "mug": return .desk
        case "bookshelf": return .bookshelf
        case "ground_and_rug": return .rug
        default: return nil
        }
    }
}

enum RoomPose {
    case walk, idle, work, sleep, look
}

enum RoomPresence {
    case home, leaving, away, entering
}
