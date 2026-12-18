import AppKit

enum SecondBrainLink {
    static let client = SecondBrainClient(vault: { VaultLocator.openVault() })
    static var available: Bool { client.refresh() != nil }
    static func openBrain(activity: String? = nil) {
        guard let vault = VaultLocator.openVault() else { return }
        var c = URLComponents();c.scheme = "obsidian";c.host = "second-brain"
        c.queryItems = [URLQueryItem(name:"vault",value:vault.lastPathComponent),URLQueryItem(name:"view",value:"next")]
        if let activity { c.queryItems! += [URLQueryItem(name:"action",value:"today"),URLQueryItem(name:"activity",value:activity)] }
        if let url = c.url { NSWorkspace.shared.open(url) }
    }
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
    private var minutes = 0
    private var tab = "next", expanded = false
    private var openGoals = Set<String>(), initializedGoals = false
    private var queuedSteps = Set<String>()
    private var mode = "surprise", filters = false
    private var message: String?
    func show() {
        guard let room else { return }
        panel.show(title: tab == "next" ? "A little free time?" : "My journey", hint: tab == "next" ? "something for this moment" : "where you are headed", relativeTo: room, size: NSSize(width: expanded ? 650 : 410, height: expanded ? 760 : 570)) { [weak self] b in self?.build(b) }
    }
    private func build(_ b: CardBuilder) {
        let client = SecondBrainLink.client
        guard let s = client.refresh() else { b.mute(client.error ?? "Open Second Brain in Obsidian first.");return }
        if let error = client.error { b.mute(error) }
        b.chips([("What next", { [weak self] in self?.tab = "next";self?.show() }), ("My journey", { [weak self] in self?.tab = "goals";self?.show() }), (expanded ? "↙ Compact" : "↗ Expand", { [weak self] in self?.expanded.toggle();self?.show() })])
        if tab == "goals" {
            let ordered = s.goals.sorted { ($0.objective != nil ? 0 : 1) < ($1.objective != nil ? 0 : 1) }
            if !initializedGoals { if let first = ordered.first { openGoals.insert(first.id) };initializedGoals = true }
            for goal in ordered {
                let isOpen = openGoals.contains(goal.id)
                let subtitle = !goal.nextStep.isEmpty ? "Next: " + goal.nextStep : goal.objective ?? (goal.kind == "practice" ? "Ongoing practice" : "No next step recorded yet")
                b.card(title: (isOpen ? "▾ " : "▸ ") + goal.title, lines: [subtitle], action: { [weak self] in if self?.openGoals.contains(goal.id) == true { self?.openGoals.remove(goal.id) } else { self?.openGoals.insert(goal.id) };self?.show() })
                if isOpen {
                    if let objective = goal.objective { b.text(objective) }
                    if !goal.progress.isEmpty { b.text(goal.progress) }
                    if !goal.steps.isEmpty {
                        b.mute("\(goal.steps.filter { $0.done }.count) of \(goal.steps.count) planned steps completed")
                        for step in goal.steps {
                            if step.done { b.text("✓ " + step.title) }
                            else if queuedSteps.contains(goal.id + step.key) { b.mute("✓ " + step.title + " · queued") }
                            else { b.chips([("○ " + step.title, { [weak self] in do { try client.completeMilestone(goal: goal,key: step.key);self?.queuedSteps.insert(goal.id + step.key);self?.message = "Step recorded for Obsidian." } catch { self?.message = error.localizedDescription };self?.show() })]) }
                        }
                    }
                    if !goal.deliverable.isEmpty { b.mute("Working toward: " + goal.deliverable) }
                    b.field("Choose a next step",value: goal.nextStep,button: "Save") { [weak self] text in do { try client.nextStep(goal: goal.id,text: text);self?.message = "Next step queued for Obsidian." } catch { self?.message = error.localizedDescription };self?.show() }
                    b.chips([("View full plan ↗", { SecondBrainLink.open(goal.note) })])
                }
            }
            b.section("hobbies")
            for hobby in s.hobbies { b.card(title: hobby.title, lines: [hobby.status.replacingOccurrences(of: "_",with: " ")], action: nil);b.chips([("Active",{ [weak self] in self?.status(hobby.id,"active") }),("Pause",{ [weak self] in self?.status(hobby.id,"paused_on_purpose") })]) }
            b.section("recent accomplishments")
            if s.accomplishments.isEmpty { b.mute("Your completed steps will gather here.") }
            for title in s.accomplishments { b.text("✓ " + title) }
        } else if s.paused { b.mute("Suggestions are paused in Second Brain.") }
        else {
            b.chips([0,5,15,30,60].map { value in ((value == 0 ? "Any time" : "\(value) min") + (value == minutes ? " ✓" : ""), { [weak self] in self?.minutes = value;self?.show() }) })
            b.chips([("Mood filter",{ [weak self] in self?.filters.toggle();self?.show() })])
            if filters { b.chips([("surprise","Anything"),("learn","Learn"),("make","Make"),("relax","Rest"),("goal","A goal"),("new","Something new")].map { item in (item.1,{ [weak self] in self?.mode = item.0;self?.show() }) }) }
            let choices = client.choices(minutes: minutes, mode: mode)
            if choices.isEmpty { b.mute("No saved choices match. Refresh in Obsidian to prepare more.") }
            for activity in choices {
                b.section(activity.lane == "goal" ? "work toward a goal" : activity.lane == "discovery" ? "try something different" : "follow your curiosity")
                if let url = client.localCover(activity.cover), let image = NSImage(contentsOf: url) { b.image(image,maxHeight: 72) }
                b.text(activity.headline.isEmpty ? activity.title : activity.headline,size: 15,bold: true)
                if !activity.headline.isEmpty { b.text(activity.title,size: 12) }
                b.mute("\(activity.minutes) min" + (activity.resource.isEmpty ? "" : " · " + activity.resource))
                if !activity.reason.isEmpty { b.text(activity.reason,size: 11) }
                b.chips([("Start ↗", { [weak self] in self?.record(activity, "accepted") }), ("Done", { [weak self] in self?.record(activity, "completed") }), ("Save", { [weak self] in self?.record(activity, "accepted", launch: false) }), ("Today ↗", { SecondBrainLink.openBrain(activity: activity.id) }), ("Not today", { [weak self] in self?.record(activity, "dismissed") })],primary: true)
            }
            b.chips([("Refresh choices in Obsidian ↗", { SecondBrainLink.openBrain() })])
        }
        if let message { b.mute(message) }
    }
    private func record(_ activity: SharedBrainActivity, _ outcome: String, launch: Bool = true) {
        do { try SecondBrainLink.client.record(activity: activity, outcome: outcome);message = "Saved. Second Brain will consolidate this when Obsidian opens.";if outcome == "accepted" && launch { SecondBrainLink.open(activity.target) } }
        catch { message = error.localizedDescription }
        show()
    }
    private func status(_ id: String, _ status: String) {
        do { try SecondBrainLink.client.hobbyStatus(id: id, status: status);message = "Hobby status queued for Second Brain." }
        catch { message = error.localizedDescription }
        show()
    }
}
