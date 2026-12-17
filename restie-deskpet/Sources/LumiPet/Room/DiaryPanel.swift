import AppKit

final class DiaryPanel: NSObject {
    private let panel = RoomPanel()
    var isVisible: Bool { panel.isVisible }

    func toggle(relativeTo room: NSWindow) {
        if panel.isVisible {
            panel.hide()
            return
        }
        panel.show(
            title: "Mycoto's diary",
            hint: "she writes when she journals or sits at the laptop. drag or resize this.",
            attributed: body(),
            relativeTo: room,
            size: NSSize(width: 400, height: 440)
        )
    }

    func hide() { panel.hide() }

    func reload() {
        guard panel.isVisible else { return }
        panel.setAttributed(body())
    }

    func reposition(relativeTo room: NSWindow) {
        panel.reposition(relativeTo: room)
    }

    private func body() -> NSAttributedString {
        let entries = MycotoDiary.shared.entries.suffix(8)
        if entries.isEmpty {
            return ShelfType.plain("Mycoto has not written yet.\nWhen she journals or works at her laptop, a little page shows up here.")
        }
        let formatter = DateFormatter()
        formatter.dateFormat = "MMM d  HH:mm"
        let out = NSMutableAttributedString()
        for entry in entries.reversed() {
            out.append(ShelfType.attr(formatter.string(from: entry.at) + "\n", size: 10, weight: .bold, color: MycotoInk.pink))
            out.append(ShelfType.attr(entry.text + "\n\n", size: 12, color: MycotoInk.bone))
        }
        return out
    }
}
