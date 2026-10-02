import SwiftUI

// @implements req.shop.0a1b2c3d4e5f Show the cart
@MainActor
struct CartView: View {
    @State
    private var count = 0
    var body: some View {
        Text("\(count)")
    }
}

#if DEBUG
func debugTotal() {}
#elseif TESTING
func testingTotal() {}
#else
func releaseTotal() {}
#endif

#Preview {
    CartView()
}
