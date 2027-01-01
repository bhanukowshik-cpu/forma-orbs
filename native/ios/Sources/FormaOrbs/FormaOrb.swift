import SwiftUI
import WebKit

public enum OrbState: String, CaseIterable, Sendable { case idle, listening, thinking, speaking }

public enum OrbPiece: String, CaseIterable, Identifiable, Sendable {
    case filament, water, silk, veil, mercury, velvet, chroma, silt, ink, face, ferro, prism, sand, nimbus, film, sun, mist, shell, fluid, corona
    public var id: String { rawValue }
    public var name: String { rawValue.prefix(1).uppercased() + rawValue.dropFirst() }
}

/// A live orb.
///
///     FormaOrb(.filament, state: state, level: meter.level)
///         .frame(width: 280, height: 280)
///
/// - color: a name from the piece ("neon pink") or a hex colour ("#7C5CFF").
/// - level: the loudness of the voice, 0 to 1. Leave it out and the orb moves to a made-up voice.
/// - background: the colour of the screen behind the orb. Match it, and the orb has no visible edge.
///
/// The orb can flare a little past its frame. It sits behind its neighbours, so text stays readable.
public struct FormaOrb: View {
    let piece: OrbPiece, state: OrbState, color: String?, level: Double?, background: Color, quality: String, onReady: (() -> Void)?
    public init(_ piece: OrbPiece = .filament, state: OrbState = .idle, color: String? = nil, level: Double? = nil, background: Color = .black, quality: String = "high", onReady: (() -> Void)? = nil) {
        self.piece = piece; self.state = state; self.color = color; self.level = level; self.background = background; self.quality = quality; self.onReady = onReady
    }
    @Environment(\.self) private var environment
    @State private var awake = false
    public var body: some View {
        GeometryReader { g in
            let side = min(g.size.width, g.size.height) * 1.3
            ZStack {
                // The first orb in an app takes a second to wake. Until then there is a soft round shape.
                Circle().fill(RadialGradient(colors: [.gray.opacity(0.26), .gray.opacity(0.08)], center: .init(x: 0.4, y: 0.34), startRadius: 0, endRadius: side * 0.3)).frame(width: side * 0.72, height: side * 0.72).opacity(awake ? 0 : 1)
                OrbWeb(options: options, level: level) { withAnimation(.easeOut(duration: 0.45)) { awake = true }; onReady?() }.opacity(awake ? 1 : 0)
            }
                .frame(width: side, height: side)
                .position(x: g.size.width / 2, y: g.size.height / 2)
        }
        .aspectRatio(1, contentMode: .fit).allowsHitTesting(false).accessibilityHidden(true).zIndex(-1)
    }
    private var options: [String: String] {
        var o = ["piece": piece.rawValue, "state": state.rawValue, "quality": quality, "background": hex(background)]
        if let color { o["color"] = color }
        return o
    }
    private func hex(_ c: Color) -> String {
        #if os(iOS)
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        UIColor(c).resolvedColor(with: UITraitCollection(userInterfaceStyle: environment.colorScheme == .dark ? .dark : .light)).getRed(&r, green: &g, blue: &b, alpha: &a)
        #else
        let n = NSColor(c).usingColorSpace(.sRGB) ?? .black; let (r, g, b) = (n.redComponent, n.greenComponent, n.blueComponent)
        #endif
        return String(format: "#%02x%02x%02x", Int((min(1, max(0, r)) * 255).rounded()), Int((min(1, max(0, g)) * 255).rounded()), Int((min(1, max(0, b)) * 255).rounded()))
    }
}

@MainActor public final class OrbBridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    var options: [String: String] = [:], sent: [String: String] = [:], level: Double?, loaded = false, onReady: (() -> Void)?
    private weak var web: WKWebView?

    func makeWeb() -> WKWebView {
        let config = WKWebViewConfiguration(); config.userContentController.add(Relay(self), name: "forma")
        let web = WKWebView(frame: .zero, configuration: config); web.navigationDelegate = self; self.web = web
        #if os(iOS)
        web.isOpaque = false; web.backgroundColor = .clear; web.scrollView.isScrollEnabled = false; web.scrollView.contentInsetAdjustmentBehavior = .never; web.isUserInteractionEnabled = false
        #else
        web.setValue(false, forKey: "drawsBackground")
        #endif
        load(); return web
    }
    private func load() {
        loaded = false; sent = [:]; lastLevel = .some(-1)
        guard let file = Bundle.module.url(forResource: "orb", withExtension: "html") else { assertionFailure("FormaOrbs: orb.html is missing"); return }
        web?.loadFileURL(file, allowingReadAccessTo: file.deletingLastPathComponent())
    }
    private var lastLevel: Double?? = .some(-1)
    func push() {
        guard loaded, let web else { return }
        if options != sent, let data = try? JSONSerialization.data(withJSONObject: options), let json = String(data: data, encoding: .utf8) {
            sent = options; web.evaluateJavaScript("forma.set(\(json))")
        }
        if lastLevel != .some(level) { lastLevel = .some(level); web.evaluateJavaScript(level.map { "forma.level(\(min(1, max(0, $0.isFinite ? $0 : 0))))" } ?? "forma.simulate()") }
    }
    public func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let body = m.body as? [String: Any], let type = body["type"] as? String else { return }
        if type == "loaded" { loaded = true; push() } else if type == "ready" { onReady?() } else if type == "error" { print("FormaOrbs:", body["detail"] ?? "") }
    }
    /// iOS may end a web view's process while the app is in the background. Bring the orb back.
    public func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }

    private final class Relay: NSObject, WKScriptMessageHandler {   // the web view keeps its handlers alive; this avoids a loop
        weak var to: OrbBridge?; init(_ to: OrbBridge) { self.to = to }
        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { to?.userContentController(c, didReceive: m) }
    }
}

#if os(iOS)
struct OrbWeb: UIViewRepresentable {
    let options: [String: String], level: Double?, onReady: (() -> Void)?
    func makeCoordinator() -> OrbBridge { OrbBridge() }
    func makeUIView(context: Context) -> WKWebView { update(context.coordinator); return context.coordinator.makeWeb() }
    func updateUIView(_ v: WKWebView, context: Context) { update(context.coordinator); context.coordinator.push() }
    private func update(_ b: OrbBridge) { b.options = options; b.level = level; b.onReady = onReady }
}
#else
struct OrbWeb: NSViewRepresentable {
    let options: [String: String], level: Double?, onReady: (() -> Void)?
    func makeCoordinator() -> OrbBridge { OrbBridge() }
    func makeNSView(context: Context) -> WKWebView { update(context.coordinator); return context.coordinator.makeWeb() }
    func updateNSView(_ v: WKWebView, context: Context) { update(context.coordinator); context.coordinator.push() }
    private func update(_ b: OrbBridge) { b.options = options; b.level = level; b.onReady = onReady }
}
#endif
