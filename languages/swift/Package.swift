// swift-tools-version:6.0
// The stele-swift language adapter: one executable that answers the
// language-adapter protocol for Swift files, built on SwiftSyntax.
import PackageDescription

let package = Package(
    name: "stele-language-swift",
    platforms: [.macOS(.v13)],
    products: [
        .executable(name: "stele-language-swift", targets: ["stele-language-swift"]),
    ],
    dependencies: [
        .package(url: "https://github.com/swiftlang/swift-syntax.git", exact: "603.0.2"),
    ],
    targets: [
        .target(
            name: "SteleSwift",
            dependencies: [
                .product(name: "SwiftSyntax", package: "swift-syntax"),
                .product(name: "SwiftParser", package: "swift-syntax"),
                .product(name: "SwiftParserDiagnostics", package: "swift-syntax"),
            ]
        ),
        .executableTarget(name: "stele-language-swift", dependencies: ["SteleSwift"]),
        .testTarget(name: "SteleSwiftTests", dependencies: ["SteleSwift"]),
    ]
)
