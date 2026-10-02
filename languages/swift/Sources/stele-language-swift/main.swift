// stele-language-swift: the stele-swift language adapter. It reads one
// request from standard input, writes one response to standard output, and
// exits with the protocol's exit code.
import SteleSwift

/// @implements req.swiftadapter.c489e251c25a Speak the protocol on standard input and output
let exchange = answer(readStandardInput())
writeStandardOutput(exchange.output)
exitProcess(exchange.exitCode)
