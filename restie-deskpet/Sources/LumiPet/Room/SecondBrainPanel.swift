import AppKit

enum SecondBrainLink {
    static let client = SecondBrainClient(vault: { VaultLocator.openVault() })
    static var available: Bool { client.refresh() != nil }
    static func open(_ target: String?) {
        guard let target, !target.isEmpty else { return }
        if let url = URL(string: target), url.scheme == "https", url.user == nil, url.password == nil { NSWorkspace.shared.open(url);return }
        guard !target.hasPrefix("/"), !target.split(separator: "/").contains(where: { $0 == ".." || $0.hasPrefix(".") }),
              !["Diary/", "Inner Life/", "Records/", "Archive/", "copilot/", "Attachments/"].contains(where: { target.hasPrefix($0) }),
              let vault = VaultLocator.openVault() else { return }
        var components = URLComponents();components.scheme = "obsidian";components.host = "open"
        components.queryItems = [URLQueryItem(name: "vault", value: vault.lastPathComponent), URLQueryItem(name: "file", value: target)]
        if let url = components.url { NSWorkspace.shared.open(url) }
    }
}

/// Explicit entry point from the corkboard; reading the snapshot never calls a model.
final class SecondBrainPanel {
    let panel = CardPanel()
    weak var room: NSWindow?
    private var minutes = 15
    private var mode = "surprise"
    private var message: String?
    func show() {
        guard let room else { return }
        panel.show(title: "Second Brain", hint: "shared goals and saved suggestions", relativeTo: room, size: NSSize(width: 460, height: 590)) { [weak self] b in self?.build(b) }
    }
    private func build(_ b: CardBuilder) {
        let client = SecondBrainLink.client
        guard let s = client.refresh() else { b.mute(client.error ?? "Open Second Brain in Obsidian first.");return }
        if let error = client.error { b.mute(error) }
        b.mute("Snapshot: \(s.generatedAt)")
        b.chips([("refresh snapshot", { [weak self] in self?.show() })])
        b.section("goals")
        for goal in s.goals.prefix(12) { b.card(title: goal.title, lines: [goal.objective ?? goal.status], action: { SecondBrainLink.open(goal.note) }) }
        b.section("what next")
        if s.paused { b.mute("Suggestions are paused in Second Brain.") }
        else {
            b.chips([5,15,30,60,120].map { value in ("\(value) min" + (value == minutes ? " ✓" : ""), { [weak self] in self?.minutes = value;self?.show() }) })
            b.chips([("surprise", "any"), ("learn", "learn"), ("make", "make"), ("relax", "rest")].map { item in (item.1 + (item.0 == mode ? " ✓" : ""), { [weak self] in self?.mode = item.0;self?.show() }) })
            let choices = client.choices(minutes: minutes, mode: mode)
            if choices.isEmpty { b.mute("No saved choices match. Ask What Next in Obsidian for a new pool.") }
            for activity in choices {
                b.card(title: activity.title, lines: ["\(activity.minutes) min · \(activity.status)"], action: nil)
                b.chips([("start", { [weak self] in self?.record(activity, "accepted") }), ("done", { [weak self] in self?.record(activity, "completed") }), ("not today", { [weak self] in self?.record(activity, "dismissed") })])
            }
        }
        b.section("hobbies")
        for hobby in s.hobbies.prefix(10) {
            b.card(title: hobby.title, lines: [hobby.status.replacingOccurrences(of: "_", with: " ")], action: nil)
            b.chips([("active", { [weak self] in self?.status(hobby.id, "active") }), ("pause", { [weak self] in self?.status(hobby.id, "paused_on_purpose") })])
        }
        if !s.accomplishments.isEmpty { b.section("recent accomplishments");for title in s.accomplishments { b.text(title) } }
        if let message { b.mute(message) }
    }
    private func record(_ activity: SharedBrainActivity, _ outcome: String) {
        do { try SecondBrainLink.client.record(activity: activity, outcome: outcome);message = "Saved. Second Brain will consolidate this when Obsidian opens.";if outcome == "accepted" { SecondBrainLink.open(activity.target) } }
        catch { message = error.localizedDescription }
        show()
    }
    private func status(_ id: String, _ status: String) {
        do { try SecondBrainLink.client.hobbyStatus(id: id, status: status);message = "Hobby status queued for Second Brain." }
        catch { message = error.localizedDescription }
        show()
    }
}
