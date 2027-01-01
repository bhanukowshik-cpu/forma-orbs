import AVFoundation
import Combine

/// Turns sound into the one number an orb needs. Feed it the buffers you already have, from the microphone
/// or from your assistant's voice, and pass `level` to `FormaOrb`. The sound is measured and forgotten.
///
///     engine.inputNode.installTap(onBus: 0, bufferSize: 1024, format: nil) { buffer, _ in meter.hear(buffer) }
public final class VoiceMeter: ObservableObject, @unchecked Sendable {
    @MainActor @Published public private(set) var level: Double = 0
    private let lock = NSLock(); private var peak = 0.03, value = 0.0, queue: [Double] = [], timer: Timer?
    public init() {}

    /// Safe to call from the audio thread.
    public func hear(_ buffer: AVAudioPCMBuffer) {
        guard let data = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
        // One reading for every sixtieth of a second of sound, so the orb moves evenly even when buffers are long.
        let n = Int(buffer.frameLength), chunk = max(64, Int(buffer.format.sampleRate / 60)); var out: [Double] = []
        for start in stride(from: 0, to: n, by: chunk) {
            let end = min(n, start + chunk); var sum: Float = 0; for i in start..<end { let x = data[i * buffer.stride]; sum += x * x }
            out.append(Double((sum / Float(end - start)).squareRoot()))
        }
        lock.lock(); queue.append(contentsOf: out); if queue.count > 30 { queue.removeFirst(queue.count - 30) }; lock.unlock()
    }
    @MainActor public func start() {
        guard timer == nil else { return }
        let t = Timer(timeInterval: 1 / 60, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.tick() } }
        RunLoop.main.add(t, forMode: .common); timer = t
    }
    @MainActor public func stop() { timer?.invalidate(); timer = nil; lock.lock(); queue = []; value = 0; lock.unlock(); level = 0 }

    @MainActor private func tick() {
        lock.lock(); let rms = queue.isEmpty ? 0 : queue.removeFirst()
        // Microphones and voices differ hugely in loudness, so measure against the recent loudest moment.
        if rms > 0.004 { peak = max(rms, peak * 0.995, 0.02) }
        let open = min(1, max(0, (rms - 0.004) / 0.008)), x = pow(min(1, max(0, (rms / peak - 0.12) / 0.88)), 1.2) * open
        value += (x - value) * (1 - exp(-(1 / 60) / (x > value ? 0.045 : 0.16))); let v = value; lock.unlock()
        if abs(v - level) > 0.002 || (v < 0.002 && level != 0) { level = v < 0.002 ? 0 : v }
    }
}
