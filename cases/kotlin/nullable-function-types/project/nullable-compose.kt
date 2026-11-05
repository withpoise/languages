package example
import androidx.compose.runtime.Composable
fun content(leading: (@Composable () -> Unit)? = null) {}
fun AppBar(leading: (@Composable () -> Unit)? = null) {}
fun ListRow(leading: (@Composable () -> Unit)? = null, trailing: (@Composable () -> Unit)? = null) {}
