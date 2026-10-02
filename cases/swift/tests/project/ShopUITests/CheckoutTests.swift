import XCTest

class CheckoutCase: XCTestCase {}

final class PaymentTests: CheckoutCase {
    // @verifies scn.shop.0a1b2c3d4e5f.e2e
    func testRefunds() async throws {}
    func helper() {}
    func testWith(_ count: Int) {}
    static func testShared() {}
    private func testHidden() {}
}

extension PaymentTests {
    func testVoids() {}
}

final class ReceiptTests: SharedCase {
    func testPrints() {}
}
