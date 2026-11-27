import SwiftUI
import UIKit
import WebKit

@main
struct PhotoArchiveApp: App {
    var body: some Scene {
        WindowGroup {
            ArchiveScreen().ignoresSafeArea()
        }
    }
}

private struct ArchiveScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> ArchiveController { ArchiveController() }
    func updateUIViewController(_ controller: ArchiveController, context: Context) {}
}

final class ArchiveController: UIViewController, WKNavigationDelegate {
    private let adapter = PhotoAdapter()
    private lazy var assets = ArchiveScheme(adapter: adapter)
    private lazy var handler = ArchiveBridge(controller: self, adapter: adapter)
    private lazy var media = ArchiveMediaPlayback(adapter: adapter) { [weak self] token, failed in
        self?.web.callAsyncJavaScript("window.archiveMediaFinished(token, failed)",
                                      arguments: ["token": token, "failed": failed], in: nil, in: .page) { _ in }
    }
    private var web: WKWebView!
    private var webReady = false
    private var preparingShare = false

    override func viewDidLoad() {
        super.viewDidLoad()
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(assets, forURLScheme: "photoarchive")
        configuration.userContentController.add(handler, name: "photoArchive")
        web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 17/255, green: 14/255, blue: 12/255, alpha: 1)
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.topAnchor.constraint(equalTo: view.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        adapter.onChange = { [weak self] in self?.notifyLibraryChange() }
        NotificationCenter.default.addObserver(self, selector: #selector(notifyLibraryChange),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(stopWhenInactive),
                                               name: UIApplication.willResignActiveNotification, object: nil)
        web.load(URLRequest(url: URL(string: "photoarchive://app/index.html")!))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webReady = true
        notifyLibraryChange()
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        decisionHandler(url?.scheme == "photoarchive" && url?.host == "app" ? .allow : .cancel)
    }

    @objc private func notifyLibraryChange() {
        guard webReady else { return }
        web.evaluateJavaScript("window.archiveNativeLibraryChanged?.()")
    }

    func answer(_ result: [String: Any]) {
        web.callAsyncJavaScript("window.archiveNativeReply(reply)", arguments: ["reply": result],
                                in: nil, in: .page) { _ in }
    }

    func sharePhoto(id: String, demoFile: String?) async throws {
        let unavailable = ArchiveBridgeError("暂时无法打开分享面板，请重试。")
        guard !preparingShare, presentedViewController == nil else { throw unavailable }
        preparingShare = true
        defer { preparingShare = false }
        let files = FileManager.default
        var directory: URL?
        var handedOff = false
        defer {
            if !handedOff, let directory { try? files.removeItem(at: directory) }
        }

        let file: URL
        if let demoFile {
            guard demoFile.range(of: "^[a-z]+\\.jpg$", options: .regularExpression) != nil,
                  let resource = Bundle.main.resourceURL?.appendingPathComponent("web/photos", isDirectory: true)
                    .appendingPathComponent(demoFile), files.fileExists(atPath: resource.path) else { throw unavailable }
            file = resource
        } else {
            let work = files.temporaryDirectory.appendingPathComponent("photo-share-" + UUID().uuidString, isDirectory: true)
            try files.createDirectory(at: work, withIntermediateDirectories: false)
            directory = work
            file = try await adapter.writeShareFile(for: id, in: work)
        }

        guard viewIfLoaded?.window != nil, presentedViewController == nil else { throw unavailable }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        }
        sheet.completionWithItemsHandler = { [directory] _, _, _, _ in
            if let directory { try? FileManager.default.removeItem(at: directory) }
        }
        present(sheet, animated: true)
        handedOff = true
    }

    func playMedia(id: String, token: String, bounds: [String: Double]) throws {
        guard let asset = adapter.asset(id), let x = bounds["x"], let y = bounds["y"],
              let width = bounds["width"], let height = bounds["height"],
              let viewport = bounds["viewport"], [x, y, width, height, viewport].allSatisfy(\.isFinite),
              width > 0, height > 0, viewport > 0 else {
            throw ArchiveBridgeError("无法访问这个媒体项目。")
        }
        let scale = web.bounds.width / viewport
        let local = CGRect(x: x * scale, y: y * scale, width: width * scale, height: height * scale)
        media.play(asset: asset, token: token, in: view, frame: web.convert(local, to: view))
    }

    func stopMedia(token: String) { media.stop(token: token) }

    func zoomMedia(token: String, zoom: [String: Double]) {
        guard let scale = zoom["scale"], let x = zoom["x"], let y = zoom["y"], let viewport = zoom["viewport"],
              [scale, x, y, viewport].allSatisfy(\.isFinite), (1...4).contains(scale), viewport > 0 else { return }
        let units = web.bounds.width / viewport
        media.zoom(token: token, scale: scale, x: x * units, y: y * units)
    }

    func pauseMedia(token: String, paused: Bool) { media.setPaused(token: token, paused: paused) }

    @objc private func stopWhenInactive() { media.end(failed: false) }
}

private struct ArchiveBridgeError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

private final class ArchiveBridge: NSObject, WKScriptMessageHandler {
    private weak var controller: ArchiveController?
    private let adapter: PhotoAdapter
    private let storage = ArchiveStorage()
    private let syncSession = URLSession(configuration: .ephemeral, delegate: BlockRedirect(), delegateQueue: nil)

    init(controller: ArchiveController, adapter: PhotoAdapter) {
        self.controller = controller
        self.adapter = adapter
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let request = message.body as? [String: Any],
              let id = request["id"] as? String, let action = request["action"] as? String else { return }
        let payload = request["payload"] as? [String: Any] ?? [:]
        Task { @MainActor in
            do {
                let value = try await perform(action, payload)
                controller?.answer(["id": id, "value": value])
            } catch {
                controller?.answer(["id": id, "error": error.localizedDescription])
            }
        }
    }

    @MainActor
    private func perform(_ action: String, _ payload: [String: Any]) async throws -> Any {
        let ids = payload["ids"] as? [String] ?? []
        let profileId = payload["profileId"] as? String ?? "default"
        guard profileId == "default" || profileId.range(of: "^[a-f0-9]{32}$", options: .regularExpression) != nil else {
            throw ArchiveBridgeError("本机账号编号无效。")
        }
        let stateKey = profileId == "default" ? "state" : "state-" + profileId
        switch action {
        case "loadProfiles":
            let saved: [String: Any]? = try storage.read("profiles")
            return saved ?? [:]
        case "saveProfiles":
            guard let profiles = payload["profiles"] as? [String: Any] else { throw ArchiveBridgeError("本机账号格式无效。") }
            try storage.write(profiles, as: "profiles")
        case "loadState":
            let saved: [String: Any]? = try storage.read(stateKey)
            return saved ?? [:]
        case "saveState":
            guard let state = payload["state"] as? [String: Any] else { throw ArchiveBridgeError("本机记录格式无效。") }
            try storage.write(state, as: stateKey)
        case "list":
            return await adapter.list()
        case "requestAccess":
            guard let controller else { break }
            await adapter.requestAccess(from: controller)
        case "sizes":
            return await adapter.sizes(of: ids)
        case "sharePhoto":
            guard let controller, let id = payload["id"] as? String else { throw ArchiveBridgeError("无法分享这个媒体项目。") }
            try await controller.sharePhoto(id: id, demoFile: payload["demoFile"] as? String)
        case "playMedia":
            guard let controller, let id = payload["id"] as? String, let token = payload["token"] as? String,
                  let bounds = payload["bounds"] as? [String: Double] else { throw ArchiveBridgeError("无法播放这个媒体项目。") }
            try controller.playMedia(id: id, token: token, bounds: bounds)
            if let zoom = payload["zoom"] as? [String: Double] { controller.zoomMedia(token: token, zoom: zoom) }
        case "stopMedia":
            if let token = payload["token"] as? String { controller?.stopMedia(token: token) }
        case "zoomMedia":
            if let token = payload["token"] as? String, let zoom = payload["zoom"] as? [String: Double] {
                controller?.zoomMedia(token: token, zoom: zoom)
            }
        case "pauseMedia":
            if let token = payload["token"] as? String, let paused = payload["paused"] as? Bool {
                controller?.pauseMedia(token: token, paused: paused)
            }
        case "delete":
            guard let eventId = payload["eventId"] as? String else { throw ArchiveBridgeError("缺少整理记录编号。") }
            if let prior = try storage.receipts(for: profileId).first(where: { $0.event["id"] as? String == eventId }) {
                return prior.value
            }
            let receipt = try await adapter.delete(ids, eventId: eventId)
            // Keep the receipt available in memory if the first disk write fails.
            try? storage.remember(receipt, for: profileId)
            return receipt.value
        case "receipts":
            return try storage.receipts(for: profileId).map(\.value)
        case "acknowledge":
            if let id = payload["id"] as? String { try storage.forget(id, for: profileId) }
        case "syncOrigin":
            return Bundle.main.object(forInfoDictionaryKey: "PhotoArchiveSyncOrigin") as? String ?? ""
        case "accountSync":
            return try await sync(payload)
        case "chrome":
            controller?.overrideUserInterfaceStyle = payload["scheme"] as? String == "light" ? .light : .dark
        default:
            throw ArchiveBridgeError("当前版本不支持此操作。")
        }
        return NSNull()
    }

    private func sync(_ payload: [String: Any]) async throws -> [String: Any] {
        guard let address = payload["url"] as? String, let url = URL(string: address),
              url.scheme == "https", url.user == nil, url.password == nil,
              url.path.hasSuffix("/api/account-sync"), url.query == nil, url.fragment == nil,
              let content = payload["payload"] as? [String: Any] else {
            throw ArchiveBridgeError("同步服务器或记录格式无效。")
        }
        var request = URLRequest(url: url, timeoutInterval: 12)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: content)
        let (data, response) = try await syncSession.data(for: request)
        guard let result = response as? HTTPURLResponse else {
            throw ArchiveBridgeError("服务器未返回整理记录。")
        }
        let body = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        return ["status": result.statusCode, "body": body]
    }
}

private final class BlockRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct DeletionReceipt {
    var ids: [String]
    var event: [String: Any]

    var value: [String: Any] { ["ids": ids, "event": event] }
}

private final class ArchiveStorage {
    private var unflushed: [String: [DeletionReceipt]] = [:]

    private func receiptKey(_ profileId: String) -> String { profileId == "default" ? "receipts" : "receipts-" + profileId }

    private func url(for name: String) throws -> URL {
        let base = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                               appropriateFor: nil, create: true)
        return base.appendingPathComponent("photo-archive-" + name + ".json")
    }

    func read<T>(_ name: String) throws -> T? {
        let file = try url(for: name)
        guard FileManager.default.fileExists(atPath: file.path) else { return nil }
        return try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? T
    }

    func write(_ value: Any, as name: String) throws {
        try JSONSerialization.data(withJSONObject: value).write(to: url(for: name),
                                                                 options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    func receipts(for profileId: String) throws -> [DeletionReceipt] {
        let saved: [[String: Any]] = try read(receiptKey(profileId)) ?? []
        let rows = saved.compactMap { row -> DeletionReceipt? in
            guard let ids = row["ids"] as? [String], let event = row["event"] as? [String: Any] else { return nil }
            return DeletionReceipt(ids: ids, event: event)
        }
        return rows + (unflushed[profileId] ?? [])
    }

    func remember(_ receipt: DeletionReceipt, for profileId: String) throws {
        unflushed[profileId, default: []].append(receipt)
        try write(receipts(for: profileId).map(\.value), as: receiptKey(profileId))
        unflushed.removeValue(forKey: profileId)
    }

    func forget(_ id: String, for profileId: String) throws {
        let kept = try receipts(for: profileId).filter { $0.event["id"] as? String != id }
        try write(kept.map(\.value), as: receiptKey(profileId))
        unflushed.removeValue(forKey: profileId)
    }
}
