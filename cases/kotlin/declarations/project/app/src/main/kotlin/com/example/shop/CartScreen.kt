package com.example.shop

@Composable
fun CartScreen(cart: Cart) {
    fun format() = ""
    val label = format()
}

internal fun String.shout(): String = uppercase()

private const val TAG = "cart"
var visits = 0
val (first, second) = 1 to 2
val Book.subtitle: String
    get() = title
