import Testing

@Suite("Totals") struct TotalsTests {
    // @verifies scn.cart.0a1b2c3d4e5f.unit
    @Test("sums prices") func sumsPrices() {}
    @Test(arguments: [1, 2]) func adds(count: Int) {}
    struct Discounts {
        @Test func appliesCoupon(_ code: String = "", to cart: Int = 0) {}
    }
}

extension TotalsTests {
    @Test func roundsDown() {}
}

// @verifies scn.cart.1a2b3c4d5e6f.unit
@Test func emptyCart() {}
