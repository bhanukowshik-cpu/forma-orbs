// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "FormaOrbs",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [.library(name: "FormaOrbs", targets: ["FormaOrbs"])],
    targets: [.target(name: "FormaOrbs", path: "native/ios/Sources/FormaOrbs", resources: [.copy("Resources/orb.html")])]
)
