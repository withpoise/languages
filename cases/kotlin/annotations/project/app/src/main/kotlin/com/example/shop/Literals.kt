package com.example.shop

val plain = "// @implements req.fake.1a2b3c4d5e6f"
val raw = """
    /* @implements req.fake.2b3c4d5e6f7a */
"""
val template = "${"// @implements req.fake.3c4d5e6f7a8b"} done"

/**
 * Totals the cart.
 *
 * @implements req.cart.1a2b3c4d5e6f Total the cart
 */
fun total(): Int = 0
