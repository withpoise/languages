plugins {
    id("com.android.application")
}

fun versionCode() = 3

val generate by tasks.registering {
    doLast { println("generated") }
}
