import AppKit

/// Spotify / Apple Music via AppleScript. Never launches those apps. Never reads track titles.
enum MusicProbe {
    struct Result {
        var playing: Bool
        var app: String?
        var tempo: Double?
        var probed: Bool
    }

    static func probe() -> Result {
        if running("com.spotify.client"), isPlaying(app: "Spotify") {
            return Result(playing: true, app: "Spotify", tempo: nil, probed: true)
        }
        if running("com.apple.Music"), isPlaying(app: "Music") {
            return Result(playing: true, app: "Music", tempo: nil, probed: true)
        }
        let probed = running("com.spotify.client") || running("com.apple.Music")
        return Result(playing: false, app: nil, tempo: nil, probed: probed)
    }

    private static func running(_ bundle: String) -> Bool {
        NSWorkspace.shared.runningApplications.contains { $0.bundleIdentifier == bundle }
    }

    private static func isPlaying(app: String) -> Bool {
        let source = """
        tell application "\(app)"
          if player state is playing then return "playing"
        end tell
        return "stopped"
        """
        var error: NSDictionary?
        guard let script = NSAppleScript(source: source) else { return false }
        let result = script.executeAndReturnError(&error)
        return result.stringValue?.lowercased().contains("playing") == true
    }
}
