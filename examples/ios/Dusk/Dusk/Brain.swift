import Foundation
import FoundationModels

/// What thinks. Put your own model here: give back the words to say, and the rest of the app stays the same.
protocol Brain: AnyObject { func reply(to text: String) async throws -> String }

struct BrainProblem: LocalizedError { let errorDescription: String? ; init(_ s: String) { errorDescription = s } }

/// Apple's model, on the phone. Free, private, and needs no key.
@available(iOS 26, *) final class OnDeviceBrain: Brain {
    private var session: LanguageModelSession?
    func reply(to text: String) async throws -> String {
        guard case .available = SystemLanguageModel.default.availability else { throw BrainProblem("Apple Intelligence is off on this phone, so Dusk can't think yet. Turn it on in Settings.") }
        let s = session ?? LanguageModelSession(instructions: "You are Dusk, a calm companion people talk to at the end of the day. You are heard, not read: answer in one to three short spoken sentences, warm and plain, with no lists, symbols or emoji. Ask at most one gentle question.")
        session = s
        do { return try await s.respond(to: text).content } catch { print("Dusk:", error); session = nil; throw BrainProblem("The phone's model couldn't answer just now. Try again in a moment.") }
    }
}

/// Written answers, for trying the app where no model runs. Launch with -demo. Nothing here is AI.
final class DemoBrain: Brain {
    private var n = 0
    private let lines = ["That sounds like a big one to put down. What are you proudest of?", "Then let tomorrow wait until tomorrow. You've done enough for today."]
    func reply(to text: String) async throws -> String { try await Task.sleep(for: .seconds(2.2)); defer { n += 1 }; return lines[n % lines.count] }
}

func makeBrain() -> Brain? {
    if ProcessInfo.processInfo.arguments.contains("-demo") { return DemoBrain() }
    if #available(iOS 26, *) { return OnDeviceBrain() }
    return nil
}
