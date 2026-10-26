package com.example.shop

import org.junit.Test

class CartTest {
    // @verifies scn.cart.1a2b3c4d5e6f.unit
    @Test
    fun addsBook() {}

    @org.junit.Test(expected = IllegalStateException::class)
    fun rejectsNegative() {}

    @ParameterizedTest
    fun addsCount(count: Int) {}

    @Test
    fun `pays by card`() {}

    @Test
    private fun hidden() {}

    fun helper() {}

    inner class Refunds {
        // @verifies scn.cart.2b3c4d5e6f7a.unit
        @Test
        fun refundsCard() {}
    }

    companion object {
        @Test
        fun shared() {}
    }
}
