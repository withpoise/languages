let plain = "// @implements req.cart.000000000001"
let multi = """
    /* @implements req.cart.000000000002 */
    """
let raw = #"// @implements req.cart.000000000003"#
let pattern = /@implements req/
/// @implements req.cart.0a1b2c3d4e5f Parse a coupon
func parseCoupon() {}
