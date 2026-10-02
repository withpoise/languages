// Unit tests of the adapter's internals. The behavior the specification
// states is proven through the built executable in ../../tests/*.test.ts.
import Testing

@testable import SteleSwift

@Suite struct JSONReaderTests {
    @Test func keepsFieldOrderAndIntegers() throws {
        let value = try parseJSON(Array(#"{"b": 1, "a": [true, null, 2.5, "xé😀"]}"#.utf8))
        #expect(value == .object([
            JSON.Field("b", .integer(1)),
            JSON.Field("a", .array([.bool(true), .null, .number("2.5"), .string("xé😀")])),
        ]))
    }

    @Test func refusesDuplicatesTrailingContentAndBadEscapes() {
        for text in [#"{"a":1,"a":2}"#, "{} {}", #""\x""#, #""\ud800""#, "[1,]", "01", "\"a\u{01}\""] {
            #expect(throws: JSONError.self) { try parseJSON(Array(text.utf8)) }
        }
    }

    @Test func refusesInvalidUTF8InStrings() {
        #expect(throws: JSONError.self) { try parseJSON([0x22, 0xFF, 0x22]) }
    }
}

@Suite struct JSONWriterTests {
    @Test func escapesOnlyWhatJSONRequires() {
        let value = JSON.object([JSON.Field("text", .string("a\"b\\c\n\u{01}é/<>"))])
        #expect(String(decoding: value.encoded(), as: UTF8.self) == "{\"text\":\"a\\\"b\\\\c\\n\\u0001é/<>\"}\n")
    }
}

@Suite struct PathTests {
    @Test func acceptsOnlyCleanRelativePaths() {
        #expect(isCleanRelative("Sources/Cart/Cart.swift"))
        for path in ["", "/a.swift", "a//b.swift", "./a.swift", "a/../b.swift", "..", "a/", "a\\b.swift"] {
            #expect(!isCleanRelative(path), "\(path)")
        }
    }

    @Test func cleansJoinedPathsInsideTheRoot() {
        #expect(cleanPath("Packages/Core/../Billing") == "Packages/Billing")
        #expect(cleanPath("./Sources") == "Sources")
        #expect(cleanPath("..") == nil)
        #expect(cleanPath("a/../..") == nil)
        #expect(directory(of: "Package.swift") == ".")
        #expect(directory(of: "Sources/Cart/Cart.swift") == "Sources/Cart")
    }

    @Test func classifiesRolesByFoldersAndNames() {
        #expect(role(of: "Tests/CartTests/Totals.swift") == "test")
        #expect(role(of: "ShopUITests/Launch.swift") == "test")
        #expect(role(of: "Shop/CheckoutTests.swift") == "test")
        #expect(role(of: "Sources/Cart/CartTesting.swift") == "code")
        #expect(role(of: "Sources/Testing/Fixtures.swift") == "code")
        #expect(role(of: "Tests.swift") == "test")
    }
}

@Suite struct ManifestTests {
    @Test func readsLiteralTargetsAndLocalPackagesWhereverTheyAppear() {
        let manifest = readManifest("""
            let shared: [Target] = [.target(name: "Cart", path: "Modules/Cart")]
            let package = Package(
                name: "Shop",
                dependencies: [.package(path: "../Core"), .package(url: "https://example.invalid/x.git", from: "1.0.0")],
                targets: shared + [
                    .executableTarget(name: "Shop"),
                    .testTarget(name: "ShopTests"),
                    Target.macro(name: "ShopMacros"),
                    .target(name: "Dynamic\\(suffix)"),
                ]
            )
            """)
        #expect(manifest.modules == [
            ModuleDeclaration(name: "Cart", isTest: false, path: "Modules/Cart"),
            ModuleDeclaration(name: "Shop", isTest: false, path: nil),
            ModuleDeclaration(name: "ShopTests", isTest: true, path: nil),
            ModuleDeclaration(name: "ShopMacros", isTest: false, path: nil),
        ])
        #expect(manifest.localPackages == ["../Core"])
    }
}
