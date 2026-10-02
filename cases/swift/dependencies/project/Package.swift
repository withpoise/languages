// swift-tools-version:6.0
import PackageDescription

let targets: [Target] = [
    .target(name: "Cart"),
    .target(name: "Pricing", path: "Modules/Pricing"),
    .testTarget(name: "CartTests", dependencies: ["Cart"]),
]
let package = Package(
    name: "Shop",
    dependencies: [.package(path: "Packages/Core")],
    targets: targets
)
