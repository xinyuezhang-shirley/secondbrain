import AppKit

/// Checkpoints you can drag to reorder, click to rename, × to remove.
/// Calls `onChange` with the new order after every change.
final class CheckpointEditor: NSView, NSTextFieldDelegate {
    static let rowHeight: CGFloat = 30

    var onChange: (([(id: String?, title: String)]) -> Void)?
    private var items: [(id: String?, title: String)]
    private var rows: [Row] = []
    private var dragIndex: Int?

    override var isFlipped: Bool { true }

    init(width: CGFloat, items: [(id: String?, title: String)]) {
        self.items = items
        super.init(frame: NSRect(x: 0, y: 0, width: width, height: CGFloat(max(items.count, 1)) * Self.rowHeight))
        rebuildRows()
    }

    required init?(coder: NSCoder) { fatalError() }

    private final class Grip: NSView {
        var onDown: ((NSPoint) -> Void)?
        var onDrag: ((NSPoint) -> Void)?
        var onUp: (() -> Void)?
        override var isFlipped: Bool { true }
        override func draw(_ dirtyRect: NSRect) {
            MycotoInk.mute.setFill()
            for row in 0..<3 {
                for col in 0..<2 {
                    NSBezierPath(rect: NSRect(x: 5 + CGFloat(col) * 5, y: 8 + CGFloat(row) * 5, width: 2, height: 2)).fill()
                }
            }
        }
        override func resetCursorRects() { addCursorRect(bounds, cursor: .openHand) }
        override func mouseDown(with event: NSEvent) { NSCursor.closedHand.set(); onDown?(event.locationInWindow) }
        override func mouseDragged(with event: NSEvent) { onDrag?(event.locationInWindow) }
        override func mouseUp(with event: NSEvent) { NSCursor.openHand.set(); onUp?() }
    }

    private final class Row: NSView {
        let grip = Grip()
        let field = NSTextField(string: "")
        let remove = ClosureButton(title: "×", onClick: {})
        override var isFlipped: Bool { true }
    }

    private func rebuildRows() {
        rows.forEach { $0.removeFromSuperview() }
        rows = items.enumerated().map { index, item in
            let row = Row(frame: NSRect(x: 0, y: CGFloat(index) * Self.rowHeight, width: bounds.width, height: Self.rowHeight - 4))
            row.wantsLayer = true
            row.layer?.backgroundColor = Ink.card.cgColor
            row.layer?.borderColor = MycotoInk.shelf.withAlphaComponent(0.45).cgColor
            row.layer?.borderWidth = 1

            row.grip.frame = NSRect(x: 2, y: 0, width: 20, height: Self.rowHeight - 4)
            row.grip.onDown = { [weak self] _ in self?.dragIndex = self?.rows.firstIndex(where: { $0 === row }) }
            row.grip.onDrag = { [weak self] point in self?.drag(to: point) }
            row.grip.onUp = { [weak self] in self?.endDrag() }
            row.addSubview(row.grip)

            row.field.stringValue = item.title
            row.field.font = Ink.regular(12)
            row.field.textColor = MycotoInk.bone
            row.field.isBordered = false
            row.field.drawsBackground = false
            row.field.focusRingType = .none
            row.field.placeholderString = "checkpoint"
            row.field.delegate = self
            row.field.frame = NSRect(x: 26, y: 5, width: bounds.width - 60, height: 18)
            row.addSubview(row.field)

            row.remove.isBordered = false
            row.remove.font = NSFont.systemFont(ofSize: 15, weight: .medium)
            row.remove.contentTintColor = MycotoInk.mute
            row.remove.toolTip = "Remove this checkpoint"
            row.remove.frame = NSRect(x: bounds.width - 28, y: 2, width: 24, height: 22)
            row.remove.onClick = { [weak self] in
                guard let self, let i = self.rows.firstIndex(where: { $0 === row }) else { return }
                self.items.remove(at: i)
                self.onChange?(self.items)
            }
            row.addSubview(row.remove)
            addSubview(row)
            return row
        }
    }

    private func layoutRows(animated: Bool) {
        for (i, row) in rows.enumerated() {
            let frame = NSRect(x: 0, y: CGFloat(i) * Self.rowHeight, width: bounds.width, height: Self.rowHeight - 4)
            if animated { row.animator().frame = frame } else { row.frame = frame }
        }
    }

    private func drag(to windowPoint: NSPoint) {
        guard let from = dragIndex else { return }
        let y = convert(windowPoint, from: nil).y
        let to = min(max(Int(y / Self.rowHeight), 0), rows.count - 1)
        guard to != from else { return }
        rows.insert(rows.remove(at: from), at: to)
        items.insert(items.remove(at: from), at: to)
        dragIndex = to
        layoutRows(animated: true)
        rows[to].layer?.borderColor = MycotoInk.pink.cgColor
    }

    private func endDrag() {
        guard dragIndex != nil else { return }
        dragIndex = nil
        rows.forEach { $0.layer?.borderColor = MycotoInk.shelf.withAlphaComponent(0.45).cgColor }
        onChange?(items)
    }

    func controlTextDidEndEditing(_ obj: Notification) {
        guard let field = obj.object as? NSTextField,
              let i = rows.firstIndex(where: { $0.field === field }) else { return }
        let title = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard title != items[i].title else { return }
        if title.isEmpty { items.remove(at: i) } else { items[i].title = title }
        onChange?(items)
    }
}
