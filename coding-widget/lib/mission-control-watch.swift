// Waits until Mission Control opens or closes, then prints the new state.
//
//   mission-control-watch open|closed
//
// The argument is the state the widget already knows about. macOS has no public
// notification for this, so it looks at the Dock's full-screen windows. Mission
// Control opens with one at layer 18 and two at layer 20. "Show desktop" also uses
// layer 18, but without that pair (a visible Dock is only one). The layer 20 windows
// can change while Mission Control is open, so only layer 18 decides when it closes.
// Reading window owners, layers and sizes needs no special permission.
import CoreGraphics
import Foundation

func missionControlState(known: String) -> String {
    let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
    func dockWindowSizes(layer: Int) -> [CGSize] {
        windows.compactMap {
            guard $0[kCGWindowOwnerName as String] as? String == "Dock",
                  $0[kCGWindowLayer as String] as? Int == layer,
                  let bounds = $0[kCGWindowBounds as String] as? NSDictionary else { return nil }
            return CGRect(dictionaryRepresentation: bounds)?.size
        }
    }
    guard let screen = dockWindowSizes(layer: 18).first else { return "closed" }
    if known == "open" { return "open" }
    return dockWindowSizes(layer: 20).filter { $0 == screen }.count >= 2 ? "open" : "closed"
}

let known = CommandLine.arguments.dropFirst().first ?? "closed"
// Return every few seconds even without a change. While this waits it holds one of the few
// connections Übersicht's page may have, and a reloaded widget leaves its helper behind.
// With a long wait those add up until the page can no longer load anything.
let deadline = Date().addingTimeInterval(8)
var state = known
// The parent becomes process 1 when Übersicht quits.
while state == known && Date() < deadline && getppid() != 1 {
    state = autoreleasepool { missionControlState(known: known) }
    if state == known { usleep(60_000) }
}
print(state)
