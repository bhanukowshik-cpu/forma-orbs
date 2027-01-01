import FormaOrbs
import SwiftUI

struct TalkView: View {
    @StateObject private var dusk = Companion()
    @AppStorage("piece") private var piece = OrbPiece.filament.rawValue
    @AppStorage("colour") private var colour = ""
    @State private var choosing = false
    @State private var typing = false
    @State private var draft = ""
    @FocusState private var focused: Bool

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Dusk").font(.system(size: 17, weight: .semibold))
                Spacer()
                Button { choosing = true } label: { Image(systemName: "circle.hexagongrid").font(.system(size: 19)).frame(width: 44, height: 44) }.accessibilityLabel("Change how Dusk looks")
            }.padding(.leading, 24).padding(.trailing, 14).foregroundStyle(.white.opacity(0.9))

            Spacer(minLength: 12)
            LevelOrb(meter: dusk.meter, piece: OrbPiece(rawValue: piece) ?? .filament, color: colour.isEmpty ? nil : colour, state: dusk.state)
                .frame(maxWidth: typing ? 170 : 290).animation(.smooth, value: typing)
            Spacer(minLength: 12)

            words.frame(height: 190, alignment: .top).padding(.horizontal, 30)
            if typing { field } else { buttons }
        }
        .background(Color.black.ignoresSafeArea())
        .sheet(isPresented: $choosing) { LookSheet(piece: $piece, colour: $colour).presentationDetents([.height(330)]).presentationBackground(.ultraThinMaterial) }
        .onAppear { let a = ProcessInfo.processInfo.arguments; if let i = a.firstIndex(of: "-say"), i + 1 < a.count { dusk.send(a[i + 1]) } }   // for demos: launch with -say "How was your day?"
    }

    @ViewBuilder private var words: some View {
        VStack(spacing: 14) {
            if let p = dusk.problem { Text(p).font(.system(size: 17)).foregroundStyle(.white.opacity(0.75)) }
            else if dusk.said.isEmpty && dusk.reply.isEmpty {
                Text(dusk.state == .listening ? "I'm listening" : "How was today?").font(.system(size: 30, weight: .medium)).contentTransition(.opacity)
            } else {
                Text(dusk.said).font(.system(size: 16)).foregroundStyle(.white.opacity(0.58)).lineLimit(2).truncationMode(.head)
                if !dusk.reply.isEmpty { Text(dusk.reply).font(.system(size: 21, weight: .medium)).lineSpacing(4).minimumScaleFactor(0.7).transition(.opacity) }
            }
        }.multilineTextAlignment(.center).foregroundStyle(.white).frame(maxWidth: .infinity).animation(.easeOut(duration: 0.35), value: dusk.reply).animation(.easeOut(duration: 0.25), value: dusk.state)
    }

    private var buttons: some View {
        HStack {
            Button { typing = true; focused = true } label: { Image(systemName: "keyboard").font(.system(size: 20)).frame(width: 56, height: 56) }.accessibilityLabel("Type instead")
            Spacer()
            Button { dusk.tap() } label: {
                Image(systemName: icon).font(.system(size: 25, weight: .medium)).contentTransition(.symbolEffect(.replace)).frame(width: 76, height: 76)
                    .foregroundStyle(dusk.state == .idle ? .black : .white).background(dusk.state == .idle ? Color.white : Color.white.opacity(0.16), in: Circle())
            }.accessibilityLabel(dusk.state == .idle ? "Talk" : dusk.state == .listening ? "Done talking" : "Stop").sensoryFeedback(.impact(weight: .light), trigger: dusk.state)
            Spacer()
            Color.clear.frame(width: 56, height: 56)
        }.foregroundStyle(.white.opacity(0.8)).padding(.horizontal, 30).padding(.bottom, 14)
    }
    private var icon: String { switch dusk.state { case .idle: "mic.fill"; case .listening: "checkmark"; default: "stop.fill" } }

    private var field: some View {
        HStack(spacing: 10) {
            TextField("Say it in writing", text: $draft).focused($focused).submitLabel(.send).onSubmit(send).padding(.horizontal, 18).frame(height: 50).background(.white.opacity(0.12), in: Capsule())
            Button { typing = false; focused = false } label: { Image(systemName: "mic.fill").frame(width: 50, height: 50).background(.white.opacity(0.12), in: Circle()) }.accessibilityLabel("Talk instead")
        }.foregroundStyle(.white).padding(.horizontal, 18).padding(.bottom, 12)
    }
    private func send() { let t = draft; draft = ""; typing = false; focused = false; dusk.send(t) }
}

/// Only this view redraws sixty times a second, not the whole screen.
private struct LevelOrb: View {
    @ObservedObject var meter: VoiceMeter
    let piece: OrbPiece, color: String?, state: OrbState
    var body: some View { FormaOrb(piece, state: state, color: color, level: meter.level) }
}

private struct LookSheet: View {
    @Binding var piece: String
    @Binding var colour: String
    private let hues = ["", "#FF5C5C", "#FF9F43", "#FFD84D", "#2ED58A", "#2FB8FF", "#7C5CFF", "#FF6AD5"]
    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            Text("How Dusk looks").font(.system(size: 20, weight: .semibold)).padding(.horizontal, 24)
            ScrollView(.horizontal, showsIndicators: false) {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(0..<3, id: \.self) { row in
                        HStack(spacing: 10) {
                            ForEach(Array(OrbPiece.allCases.enumerated()).filter { $0.offset % 3 == row }.map(\.element)) { p in
                                Button { piece = p.rawValue; colour = "" } label: { Text(p.name).font(.system(size: 16, weight: .medium)).padding(.horizontal, 18).frame(height: 44).foregroundStyle(piece == p.rawValue ? .black : .white).background(piece == p.rawValue ? Color.white : Color.white.opacity(0.12), in: Capsule()) }
                            }
                        }
                    }
                }.padding(.horizontal, 24)
            }.frame(height: 152)
            HStack(spacing: 12) {
                ForEach(hues, id: \.self) { h in
                    Button { colour = h } label: {
                        Circle().fill(h.isEmpty ? AnyShapeStyle(AngularGradient(colors: [.red, .yellow, .green, .blue, .purple, .red], center: .center)) : AnyShapeStyle(Color(hex: h))).frame(width: 30, height: 30)
                            .overlay(Circle().stroke(.white, lineWidth: colour == h ? 2.5 : 0).padding(-4)).frame(maxWidth: .infinity, minHeight: 44)
                    }.accessibilityLabel(h.isEmpty ? "Its own colour" : h)
                }
            }.padding(.horizontal, 20)
        }.padding(.top, 26).frame(maxHeight: .infinity, alignment: .top)
    }
}

private extension Color {
    init(hex: String) { let v = Int(hex.dropFirst(), radix: 16) ?? 0; self.init(red: Double(v >> 16) / 255, green: Double(v >> 8 & 255) / 255, blue: Double(v & 255) / 255) }
}
