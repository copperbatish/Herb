import AVFoundation
import AVKit
import CoreTransferable
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

// A video from Photos, copied straight into Cloak's own storage
struct PickedVideo: Transferable {
    let fileName: String
    let name: String
    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(contentType: .movie) { v in
            SentTransferredFile(CloakStore.videos.appendingPathComponent(v.fileName))
        } importing: { received in
            let ext = received.file.pathExtension.isEmpty ? "mov" : received.file.pathExtension
            let fileName = UUID().uuidString + "." + ext
            try FileManager.default.copyItem(at: received.file, to: CloakStore.videos.appendingPathComponent(fileName))
            return PickedVideo(fileName: fileName, name: received.file.lastPathComponent)
        }
    }
}

// the video, drawn in the app (taken off the screen while Cloak is in the background, so the TV keeps it)
struct PlayerView: UIViewRepresentable {
    let player: AVPlayer?
    final class V: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
    }
    func makeUIView(context: Context) -> V {
        let v = V()
        v.playerLayer.videoGravity = .resizeAspectFill
        v.backgroundColor = .black
        return v
    }
    func updateUIView(_ v: V, context: Context) { v.playerLayer.player = player }
}

// Apple's TV menu (AirPlay). Kept so "Pick a TV" can open it from any button.
final class RouteMenu {
    weak var view: AVRoutePickerView?
    func open() { view?.subviews.compactMap { $0 as? UIButton }.first?.sendActions(for: .touchUpInside) }
}

struct RoutePicker: UIViewRepresentable {
    let menu: RouteMenu
    func makeUIView(context: Context) -> AVRoutePickerView {
        let r = AVRoutePickerView()
        r.prioritizesVideoDevices = true
        r.tintColor = .white
        r.activeTintColor = UIColor(red: 0.51, green: 0.55, blue: 0.97, alpha: 1)
        menu.view = r
        return r
    }
    func updateUIView(_ v: AVRoutePickerView, context: Context) {}
}

private let indigo = Color(red: 0.39, green: 0.40, blue: 0.95)
private let indigoLight = Color(red: 0.51, green: 0.55, blue: 0.97)
private let green = Color(red: 0.20, green: 0.83, blue: 0.60)

struct ContentView: View {
    @EnvironmentObject var cloak: CloakEngine
    @State private var routeMenu = RouteMenu()
    @State private var photo: PhotosPickerItem?
    @State private var showFiles = false
    @State private var showLink = false
    @State private var link = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                header
                tv
                actions
                section("Playlist", trailing: cloak.items.isEmpty ? "" : "\(cloak.items.count) video\(cloak.items.count == 1 ? "" : "s")") { playlist }
                section("Playback") { playback }
                section("How it works") { how }
                HStack(spacing: 6) {
                    RoundedRectangle(cornerRadius: 2).fill(LinearGradient(colors: [Color(red: 0.79, green: 0.64, blue: 0.42), Color(red: 0.54, green: 0.42, blue: 0.23)], startPoint: .topLeading, endPoint: .bottomTrailing)).frame(width: 14, height: 11)
                    Text("Part of the Cardboard series").font(.caption).foregroundStyle(.secondary)
                }.frame(maxWidth: .infinity)
            }
            .padding(20)
            .frame(maxWidth: 640)
            .frame(maxWidth: .infinity)
        }
        .background(background)
        .fileImporter(isPresented: $showFiles, allowedContentTypes: [.movie, .video, .mpeg4Movie, .quickTimeMovie]) { r in
            if case .success(let url) = r { cloak.importFile(url) }
        }
        .alert("Add a video link", isPresented: $showLink) {
            TextField("https://…/video.mp4", text: $link).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
            Button("Add") { cloak.addLink(link); link = "" }
            Button("Cancel", role: .cancel) { link = "" }
        } message: { Text("A link to an .mp4 or .m3u8 video.") }
        .onChange(of: photo) { item in
            guard let item else { return }
            Task {
                if let v = try? await item.loadTransferable(type: PickedVideo.self) { cloak.addSaved(v.fileName, name: v.name) }
                else { cloak.message = "Couldn’t load that video from Photos" }
                photo = nil
            }
        }
    }

    private var background: some View {
        ZStack {
            Color(red: 0.03, green: 0.04, blue: 0.08)
            RadialGradient(colors: [indigo.opacity(0.32), .clear], center: .init(x: 0.15, y: -0.05), startRadius: 0, endRadius: 520)
            RadialGradient(colors: [green.opacity(0.10), .clear], center: .init(x: 1, y: 0.1), startRadius: 0, endRadius: 420)
        }.ignoresSafeArea()
    }

    private var header: some View {
        HStack(spacing: 12) {
            Image(systemName: "theatermasks.fill").font(.system(size: 20, weight: .semibold)).foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .background(LinearGradient(colors: [indigo, Color(red: 0.12, green: 0.11, blue: 0.29)], startPoint: .topLeading, endPoint: .bottomTrailing), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .shadow(color: indigo.opacity(0.4), radius: 10, y: 6)
            VStack(alignment: .leading, spacing: 1) {
                Text("Cloak").font(.title2.weight(.heavy))
                Text("Your TV plays this. You keep your screen.").font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            HStack(spacing: 6) {
                Circle().fill(cloak.onTV ? green : .gray).frame(width: 7, height: 7)
                Text(cloak.onTV ? (cloak.tvName ?? "On TV") : cloak.mirroring ? "Mirroring" : "Not cast").font(.caption.weight(.semibold))
            }
            .padding(.horizontal, 11).padding(.vertical, 6)
            .foregroundStyle(cloak.onTV ? green : .secondary)
            .background(.white.opacity(0.06), in: Capsule())
        }
    }

    private var tv: some View {
        VStack(spacing: 0) {
            ZStack {
                Color.black
                if cloak.showVideo, cloak.isPlaying || cloak.onTV { PlayerView(player: cloak.player) }
                if !(cloak.isPlaying || cloak.onTV) {
                    VStack(spacing: 6) {
                        Image(systemName: cloak.current == nil ? "tv" : "airplayvideo").font(.system(size: 26)).foregroundStyle(.secondary)
                            .frame(width: 54, height: 54).background(.white.opacity(0.06), in: Circle())
                        Text(cloak.current == nil ? "No video yet" : cloak.tvAround ? "TV connected" : "Ready to cloak").font(.headline)
                        Text(cloak.current == nil ? "Add a video to the playlist." : "Start Screen Mirroring or AirPlay, then tap Cloak now.")
                            .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    }.padding()
                }
                if cloak.onTV {
                    VStack {
                        HStack {
                            Label("ON TV", systemImage: "circle.fill").font(.system(size: 10.5, weight: .heavy)).labelStyle(.titleAndIcon)
                                .padding(.horizontal, 8).padding(.vertical, 4).background(.red, in: RoundedRectangle(cornerRadius: 6)).foregroundStyle(.white)
                            Spacer()
                        }
                        Spacer()
                    }.padding(10)
                }
                if cloak.isPlaying || cloak.onTV {
                    VStack {
                        Spacer()
                        HStack {
                            Text(cloak.current?.name ?? "").font(.caption.weight(.semibold)).lineLimit(1)
                            Spacer()
                            Text("\(time(cloak.progress)) / \(time(cloak.duration))").font(.caption.monospacedDigit()).opacity(0.8)
                        }
                        ProgressView(value: cloak.duration > 0 ? min(cloak.progress / cloak.duration, 1) : 0).tint(indigoLight)
                    }
                    .padding(12)
                    .background(LinearGradient(colors: [.clear, .black.opacity(0.7)], startPoint: .center, endPoint: .bottom))
                    .foregroundStyle(.white)
                }
            }
            .aspectRatio(16 / 9, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(cloak.onTV ? indigoLight.opacity(0.6) : Color.white.opacity(0.08), lineWidth: 5))
            .shadow(color: cloak.onTV ? indigo.opacity(0.45) : .black.opacity(0.5), radius: 24, y: 14)
            Trapezoid().fill(Color(red: 0.09, green: 0.10, blue: 0.17)).frame(width: 120, height: 10)
            if !cloak.message.isEmpty {
                Text(cloak.message).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.top, 12)
            }
        }
    }

    private var actions: some View {
        HStack(spacing: 9) {
            Button {
                cloak.play()
                if !cloak.tvAround { routeMenu.open() }   // no TV yet: open the TV menu straight away
            } label: {
                Label(cloak.onTV ? "Cloaking" : "Cloak now", systemImage: cloak.onTV ? "checkmark" : "theatermasks.fill")
                    .font(.headline).frame(maxWidth: .infinity, minHeight: 56)
                    .background(LinearGradient(colors: cloak.onTV ? [Color(red: 0.29, green: 0.87, blue: 0.5), Color(red: 0.06, green: 0.73, blue: 0.51)] : [indigoLight, indigo, Color(red: 0.26, green: 0.22, blue: 0.79)], startPoint: .top, endPoint: .bottom),
                                in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                    .foregroundStyle(.white)
                    .shadow(color: indigo.opacity(0.45), radius: 14, y: 8)
            }
            .disabled(cloak.current == nil).opacity(cloak.current == nil ? 0.5 : 1)
            ZStack {
                Label("Pick a TV", systemImage: "airplayvideo").font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 14).frame(minHeight: 56)
                    .background(.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                RoutePicker(menu: routeMenu).opacity(0.02)   // the real TV menu button, covering ours
            }.fixedSize()
            Button { cloak.stop() } label: {
                Image(systemName: "stop.fill").frame(width: 56, height: 56)
                    .background(.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 17, style: .continuous))
            }.accessibilityLabel("Stop")
        }
        .foregroundStyle(.white)
    }

    private var playlist: some View {
        VStack(spacing: 4) {
            if cloak.items.isEmpty {
                VStack(spacing: 6) {
                    Image(systemName: "film.stack").font(.title2).foregroundStyle(.tertiary)
                    Text("No videos yet. Add one from Photos, Files or a link.").font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }.frame(maxWidth: .infinity).padding(.vertical, 18)
            }
            ForEach(cloak.items) { it in
                let cur = it.id == cloak.current?.id
                HStack(spacing: 12) {
                    Button { cloak.select(it) } label: {
                        Image(systemName: cur && cloak.isPlaying ? "waveform" : "play.fill").font(.system(size: 14, weight: .bold))
                            .frame(width: 38, height: 38)
                            .background(cur ? AnyShapeStyle(LinearGradient(colors: [indigo, Color(red: 0.26, green: 0.22, blue: 0.79)], startPoint: .topLeading, endPoint: .bottomTrailing)) : AnyShapeStyle(Color.white.opacity(0.07)), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            .foregroundStyle(cur ? .white : indigoLight)
                    }
                    VStack(alignment: .leading, spacing: 1) {
                        Text(it.name).font(.body.weight(.semibold)).lineLimit(1)
                        Text(it.file != nil ? "Saved in Cloak" : (URL(string: it.link ?? "")?.host ?? "Link")).font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button { cloak.remove(it) } label: { Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(.tertiary).frame(width: 32, height: 32) }
                        .accessibilityLabel("Remove \(it.name)")
                }
                .padding(10)
                .background(cur ? indigo.opacity(0.14) : .clear, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .contentShape(Rectangle())
                .onTapGesture { cloak.select(it) }
            }
            HStack(spacing: 8) {
                PhotosPicker(selection: $photo, matching: .videos, photoLibrary: .shared()) { addLabel("Photos", "photo.on.rectangle") }
                Button { showFiles = true } label: { addLabel("Files", "folder") }
                Button { showLink = true } label: { addLabel("Link", "link") }
            }.padding(6)
        }
    }

    private func addLabel(_ t: String, _ icon: String) -> some View {
        Label(t, systemImage: icon).font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 44)
            .background(indigoLight.opacity(0.16), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
            .foregroundStyle(Color(red: 0.78, green: 0.8, blue: 1))
    }

    private var playback: some View {
        VStack(spacing: 0) {
            row("repeat", Color.pink, "Repeat", "Start again when it ends") { Toggle("", isOn: $cloak.repeatOn).labelsHidden().tint(green) }
            Divider().opacity(0.3)
            row("bolt.fill", green, "Auto", "When a TV connects, play the cloak on it") { Toggle("", isOn: $cloak.auto).labelsHidden().tint(green) }
            Divider().opacity(0.3)
            row("clock", .orange, "Start at", "\(Int(cloak.startAt)) seconds in") { Stepper("", value: $cloak.startAt, in: 0...36000, step: 5).labelsHidden() }
            Divider().opacity(0.3)
            row("speaker.wave.2.fill", .blue, "Volume", "On the TV") { Slider(value: $cloak.volume, in: 0...1).frame(width: 140).tint(indigoLight) }
        }
    }

    private func row<Trailing: View>(_ icon: String, _ color: Color, _ title: String, _ sub: String, @ViewBuilder trailing: () -> Trailing) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon).font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
                .frame(width: 32, height: 32).background(color.gradient, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
            VStack(alignment: .leading, spacing: 1) {
                Text(title)
                Text(sub).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            trailing()
        }.padding(10)
    }

    private var how: some View {
        VStack(alignment: .leading, spacing: 10) {
            step(1, "Open Control Center and start Screen Mirroring (or tap Pick a TV).")
            step(2, "Tap Cloak now. The TV switches to your video.")
            step(3, "Go Home and use any app. The TV keeps playing the cloak.")
            Text("Your videos are saved inside Cloak, so they’re still here next time.").font(.caption).foregroundStyle(.secondary).padding(.leading, 34)
        }.padding(10)
    }

    private func step(_ n: Int, _ t: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Text("\(n)").font(.caption.weight(.bold)).frame(width: 22, height: 22).background(indigo.opacity(0.3), in: Circle())
            Text(t).font(.subheadline)
        }
    }

    private func section<Content: View>(_ title: String, trailing: String = "", @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(title.uppercased()).font(.caption.weight(.bold)).tracking(0.8)
                Spacer()
                Text(trailing.uppercased()).font(.caption.weight(.bold)).tracking(0.8)
            }.foregroundStyle(.secondary).padding(.horizontal, 6)
            content()
                .padding(6)
                .background(.white.opacity(0.045), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(.white.opacity(0.08)))
        }
    }

    private func time(_ s: Double) -> String {
        let t = max(0, Int(s.isFinite ? s : 0))
        return String(format: "%d:%02d", t / 60, t % 60)
    }
}

struct Trapezoid: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.width * 0.18, y: 0))
        p.addLine(to: CGPoint(x: r.width * 0.82, y: 0))
        p.addLine(to: CGPoint(x: r.width, y: r.height))
        p.addLine(to: CGPoint(x: 0, y: r.height))
        p.closeSubpath()
        return p
    }
}
