package com.example.shop

class Cart(val id: String, private val owner: String, count: Int) {
    fun add(book: Book) {}

    fun add(books: List<Book>) {}

    internal var total: Int = 0

    var size: Int = 0
        private set

    constructor() : this("", "", 0)

    init {
        fun helper() = Unit
    }

    companion object {
        const val LIMIT = 50

        fun empty(): Cart = Cart()
    }

    private class Ledger {
        fun post() {}
    }
}

enum class Format {
    PAPERBACK,
    HARDCOVER {
        override fun label() = "hardcover"
    };

    open fun label() = name.lowercase()
}

sealed interface CartState {
    data object Loading : CartState
    data class Ready(val total: Long) : CartState
}

object Prices { val base = 1 }

typealias Books = List<Book>

@JvmInline
value class Isbn(val value: String)
