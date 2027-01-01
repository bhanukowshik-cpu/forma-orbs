// Opens a page in Apple's web engine, the one in Safari and iPhone apps, runs code in it and saves a picture.
// swift test/webkit.swift <url> <javascript body> <picture.png> [width height]
import WebKit
let a = CommandLine.arguments, w = a.count > 4 ? Double(a[4])! : 600, h = a.count > 5 ? Double(a[5])! : 600
final class Run: NSObject, WKNavigationDelegate {
    func webView(_ v: WKWebView, didFinish n: WKNavigation!) {
        Task { @MainActor in
            do { print(try await v.callAsyncJavaScript(a[2], arguments: [:], in: nil, contentWorld: .page) ?? "nil") } catch { print("JS", (error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error) }
            if a.count > 3, let img = try? await v.takeSnapshot(configuration: nil), let t = img.tiffRepresentation, let b = NSBitmapImageRep(data: t) { try? b.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: a[3])) }
            exit(0)
        }
    }
}
let app = NSApplication.shared; app.setActivationPolicy(.accessory); let run = Run()
let web = WKWebView(frame: .init(x: 0, y: 0, width: w, height: h)); web.navigationDelegate = run
let win = NSWindow(contentRect: web.frame, styleMask: [.borderless], backing: .buffered, defer: false); win.contentView = web; win.alphaValue = 0.02; win.ignoresMouseEvents = true; win.orderFrontRegardless()
web.load(URLRequest(url: URL(string: a[1])!)); DispatchQueue.main.asyncAfter(deadline: .now() + 50) { print("out of time"); exit(1) }; app.run()
