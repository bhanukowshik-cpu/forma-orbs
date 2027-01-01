import AVFoundation
import FormaOrbs
import Speech
import SwiftUI

/// Hears you, asks the brain, and answers out loud. The orb follows `state` and `meter`.
@MainActor final class Companion: ObservableObject {
    @Published private(set) var state: OrbState = .idle
    @Published private(set) var said = ""
    @Published private(set) var reply = ""
    @Published private(set) var problem: String?
    let meter = VoiceMeter()

    private let engine = AVAudioEngine(), player = AVAudioPlayerNode(), synth = AVSpeechSynthesizer()
    private let recogniser = SFSpeechRecognizer()
    private var request: SFSpeechAudioBufferRecognitionRequest?, task: SFSpeechRecognitionTask?
    private var silence: Task<Void, Never>?, work: Task<Void, Never>?, turn = 0
    private let brain = makeBrain()

    /// The one button: start talking, finish talking, or interrupt.
    func tap() {
        switch state {
        case .idle: work = Task { await listen() }
        case .listening: finish()
        case .thinking, .speaking: stop()
        }
    }
    func send(_ text: String) { let t = text.trimmingCharacters(in: .whitespacesAndNewlines); guard !t.isEmpty else { return }; stop(); said = t; reply = ""; problem = nil; work = Task { await answer(t) } }

    func stop() {
        turn += 1; work?.cancel(); silence?.cancel(); endListening(); synth.stopSpeaking(at: .immediate); player.stop(); meter.stop(); state = .idle
    }

    // MARK: hearing
    private func listen() async {
        said = ""; reply = ""; problem = nil
        guard await AVAudioApplication.requestRecordPermission() else { problem = "Dusk needs the microphone to hear you. You can turn it on in Settings, or type instead."; return }
        let speech = await withCheckedContinuation { c in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) } }
        guard speech == .authorized, let recogniser, recogniser.isAvailable else { problem = "Speech recognition isn't available right now. You can type instead."; return }
        guard recogniser.supportsOnDeviceRecognition else { problem = "This phone can't turn speech into words without sending it away, so Dusk won't listen. You can type instead."; return }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothHFP]); try session.setActive(true)
            let r = SFSpeechAudioBufferRecognitionRequest(); r.shouldReportPartialResults = true; r.requiresOnDeviceRecognition = true; request = r
            let format = engine.inputNode.outputFormat(forBus: 0); guard format.sampleRate > 0, format.channelCount > 0 else { throw NSError(domain: "Dusk", code: 1) }
            let meter = meter; engine.inputNode.removeTap(onBus: 0)
            Self.tapInput(engine.inputNode, format) { b in r.append(b); meter.hear(b) }
            engine.prepare(); try engine.start(); meter.start(); state = .listening
            let mine = turn
            task = recogniser.recognitionTask(with: r) { [weak self] result, _ in
                let text = result?.bestTranscription.formattedString, final = result?.isFinal ?? false
                Task { @MainActor in guard let self, self.turn == mine, self.state == .listening, let text, !text.isEmpty else { return }; self.said = text; if final { self.finish() } else { self.waitForSilence() } }
            }
        } catch { endListening(); problem = "The microphone couldn't start. You can type instead." }
    }
    /// The tap runs on the audio thread, so it must not belong to the main actor.
    private nonisolated static func tapInput(_ node: AVAudioNode, _ format: AVAudioFormat, _ hear: @escaping @Sendable (AVAudioPCMBuffer) -> Void) {
        node.installTap(onBus: 0, bufferSize: 1024, format: format) { b, _ in hear(b) }
    }
    private func waitForSilence() {
        silence?.cancel(); silence = Task { try? await Task.sleep(for: .seconds(1.4)); if !Task.isCancelled { finish() } }
    }
    private func finish() {
        guard state == .listening else { return }
        endListening(); meter.stop(); let t = said; if t.isEmpty { state = .idle } else { work = Task { await answer(t) } }
    }
    private func endListening() {
        silence?.cancel(); request?.endAudio(); task?.cancel(); request = nil; task = nil
        if engine.isRunning { engine.inputNode.removeTap(onBus: 0); engine.stop() }
    }

    // MARK: thinking
    private func answer(_ text: String) async {
        turn += 1; let mine = turn; state = .thinking; let began = ContinuousClock.now
        guard let brain else { return fail("Dusk thinks with Apple's on-device model, which needs iOS 26.") }
        do {
            let out = try await brain.reply(to: text); guard turn == mine else { return }
            let spent = ContinuousClock.now - began; if spent < .milliseconds(900) { try? await Task.sleep(for: .milliseconds(900) - spent) }; guard turn == mine else { return }
            reply = out; await speak(out, mine)
        } catch { if turn == mine { fail(error.localizedDescription) } }
    }
    private func fail(_ why: String) { problem = why; state = .idle }

    // MARK: speaking
    private func speak(_ text: String, _ mine: Int) async {
        let u = AVSpeechUtterance(string: text); u.rate = 0.47
        u.voice = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("en") }.max { $0.quality.rawValue < $1.quality.rawValue && !$1.identifier.contains("eloquence") } ?? AVSpeechSynthesisVoice(language: "en-US")
        // The voice is written into buffers and played here, so the orb moves to the very sound you hear.
        let buffers = await Self.render(synth, u); guard turn == mine, let first = buffers.first else { if turn == mine { state = .idle }; return }
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio); try AVAudioSession.sharedInstance().setActive(true)
            if player.engine == nil { engine.attach(player) }
            engine.connect(player, to: engine.mainMixerNode, format: first.format); let meter = meter; engine.mainMixerNode.removeTap(onBus: 0)
            Self.tapInput(engine.mainMixerNode, engine.mainMixerNode.outputFormat(forBus: 0)) { meter.hear($0) }
            try engine.start(); meter.start(); state = .speaking
            await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
                for b in buffers.dropLast() { player.scheduleBuffer(b) }
                player.scheduleBuffer(buffers[buffers.count - 1], completionCallbackType: .dataPlayedBack) { _ in done.resume() }
                player.play()
            }
        } catch { if turn == mine { problem = "The sound couldn't start." } }
        guard turn == mine else { return }
        engine.mainMixerNode.removeTap(onBus: 0); engine.stop(); meter.stop(); state = .idle
    }
    private nonisolated static func render(_ synth: AVSpeechSynthesizer, _ u: AVSpeechUtterance) async -> [AVAudioPCMBuffer] {
        final class Box: @unchecked Sendable { var all: [AVAudioPCMBuffer] = []; var over = false }
        let box = Box()
        return await withCheckedContinuation { c in
            synth.write(u) { b in
                guard !box.over, let pcm = b as? AVAudioPCMBuffer else { return }
                if pcm.frameLength == 0 { box.over = true; c.resume(returning: box.all); return }
                guard let f = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: pcm.format.sampleRate, channels: pcm.format.channelCount, interleaved: false), let copy = AVAudioPCMBuffer(pcmFormat: f, frameCapacity: pcm.frameLength), let conv = AVAudioConverter(from: pcm.format, to: f) else { return }
                try? conv.convert(to: copy, from: pcm); box.all.append(copy)
            }
        }
    }
}
