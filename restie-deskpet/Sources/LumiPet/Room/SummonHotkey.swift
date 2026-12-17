import Carbon
import Foundation

/// Global ⌥⇧M. Carbon, no extra package.
final class SummonHotkey {
    private var hotKeyRef: EventHotKeyRef?
    private var handlerRef: EventHandlerRef?
    var onPressed: (() -> Void)?

    func register() {
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let ok = InstallEventHandler(
            GetApplicationEventTarget(),
            { _, _, userData in
                Unmanaged<SummonHotkey>.fromOpaque(userData!).takeUnretainedValue().onPressed?()
                return noErr
            },
            1,
            &spec,
            Unmanaged.passUnretained(self).toOpaque(),
            &handlerRef
        )
        guard ok == noErr else { return }
        let hotKeyID = EventHotKeyID(signature: OSType(0x4D59544F), id: 1) // MYTO
        RegisterEventHotKey(
            UInt32(kVK_ANSI_M),
            UInt32(optionKey | shiftKey),
            hotKeyID,
            GetApplicationEventTarget(),
            0,
            &hotKeyRef
        )
    }
}
