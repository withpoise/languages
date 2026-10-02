public struct Cart {
    // @implements req.cart.0a1b2c3d4e5f Add one item
    public func add(_ item: Item) {}
    // @implements req.cart.1a2b3c4d5e6f Add several items
    public func add(_ items: [Item]) {}
    private var items: [Item] = []
    public init() {}
    public subscript(index: Int) -> Item { items[index] }
    public typealias Index = Int
}

extension Cart: Equatable {
    var total: Int { items.count }
}

public extension Cart {
    func clear() {}
}

public protocol Pricing {
    var currency: String { get }
    func price(of item: Item) -> Int
}

actor Ledger {
    enum Entry {
        case debit, credit
    }
}

let limit = 3, floor = 1
var current = 0
let (low, high) = (1, 2)
