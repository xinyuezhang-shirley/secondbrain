import AVFoundation
import Cocoa
import ServiceManagement

/// Plays the Mycoto idle loop behind the desktop icons, on every screen.
@main
final class AppDelegate: NSObject, NSApplicationDelegate {
    private var screens: [WallpaperScreen] = []
    private var statusItem: NSStatusItem!

    private let videoURL: URL = {
        let candidates = [
            "/Users/shirleyzhang/Desktop/Projects/Second Brain/restie-deskpet/art/wallpaper/mycoto-idle-loop.mp4",
            "/Users/shirleyzhang/Desktop/mycoto-idle-loop.mp4",
        ]
        for path in candidates where FileManager.default.fileExists(atPath: path) {
            return URL(fileURLWithPath: path)
        }
        return URL(fileURLWithPath: candidates[0])
    }()

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        buildMenu()
        rebuild()
        enableLoginItem()

        let center = NotificationCenter.default
        center.addObserver(
            self,
            selector: #selector(rebuild),
            name: NSApplication.didChangeScreenParametersNotification,
            object: nil
        )
        center.addObserver(
            self,
            selector: #selector(resume),
            name: NSWorkspace.didWakeNotification,
            object: nil
        )
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    @objc private func rebuild() {
        screens.forEach { $0.close() }
        screens = NSScreen.screens.map { WallpaperScreen(screen: $0, videoURL: videoURL) }
        screens.forEach { $0.start() }
    }

    @objc private func resume() {
        screens.forEach { $0.start() }
    }

    private func buildMenu() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            button.image = NSImage(systemSymbolName: "sparkles", accessibilityDescription: "Mycoto wallpaper")
        }
        let menu = NSMenu()
        let title = NSMenuItem(title: "Mycoto wallpaper", action: nil, keyEquivalent: "")
        title.isEnabled = false
        menu.addItem(title)
        menu.addItem(.separator())
        let login = NSMenuItem(title: "Open at Login", action: #selector(toggleLogin), keyEquivalent: "")
        login.target = self
        login.state = SMAppService.mainApp.status == .enabled ? .on : .off
        login.tag = 1
        menu.addItem(login)
        menu.addItem(.separator())
        let quit = NSMenuItem(title: "Quit Mycoto Wallpaper", action: #selector(quit), keyEquivalent: "q")
        quit.target = self
        menu.addItem(quit)
        statusItem.menu = menu
    }

    @objc private func toggleLogin(_ sender: NSMenuItem) {
        do {
            if SMAppService.mainApp.status == .enabled {
                try SMAppService.mainApp.unregister()
            } else {
                try SMAppService.mainApp.register()
            }
        } catch {
            NSLog("Mycoto wallpaper login item: \(error.localizedDescription)")
        }
        sender.state = SMAppService.mainApp.status == .enabled ? .on : .off
    }

    private func enableLoginItem() {
        guard SMAppService.mainApp.status != .enabled else { return }
        try? SMAppService.mainApp.register()
    }

    @objc private func quit() {
        NSApp.terminate(nil)
    }
}

final class WallpaperScreen {
    private let window: NSWindow
    private let queue = AVQueuePlayer()
    private var looper: AVPlayerLooper?

    init(screen: NSScreen, videoURL: URL) {
        window = NSWindow(
            contentRect: screen.frame,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)))
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
        window.ignoresMouseEvents = true
        window.isOpaque = true
        window.hasShadow = false
        window.backgroundColor = NSColor(srgbRed: 177 / 255, green: 178 / 255, blue: 173 / 255, alpha: 1)
        window.animationBehavior = .none
        window.setFrame(screen.frame, display: true)

        let view = PlayerView(frame: CGRect(origin: .zero, size: screen.frame.size))
        view.autoresizingMask = [.width, .height]
        window.contentView = view

        let item = AVPlayerItem(url: videoURL)
        looper = AVPlayerLooper(player: queue, templateItem: item)
        queue.isMuted = true
        queue.preventsDisplaySleepDuringVideoPlayback = false
        view.player = queue
    }

    func start() {
        window.orderFront(nil)
        queue.play()
    }

    func close() {
        queue.pause()
        window.close()
    }
}

final class PlayerView: NSView {
    let playerLayer = AVPlayerLayer()

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        playerLayer.videoGravity = .resizeAspectFill
        layer = playerLayer
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    var player: AVPlayer? {
        get { playerLayer.player }
        set { playerLayer.player = newValue }
    }

    override func layout() {
        super.layout()
        playerLayer.frame = bounds
    }
}
