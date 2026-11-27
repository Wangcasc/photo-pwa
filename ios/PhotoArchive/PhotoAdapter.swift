import Foundation
import Photos
import PhotosUI
import UIKit
import WebKit

final class PhotoAdapter: NSObject, PHPhotoLibraryChangeObserver {
    let images = PHCachingImageManager()
    private var knownSizes: [String: Int64] = [:]
    @MainActor private var sizeRequests: [String: Task<Int64?, Never>] = [:]
    var onChange: (() -> Void)?

    override init() {
        super.init()
        PHPhotoLibrary.shared().register(self)
    }

    deinit { PHPhotoLibrary.shared().unregisterChangeObserver(self) }

    func photoLibraryDidChange(_ changeInstance: PHChange) {
        DispatchQueue.main.async { [weak self] in self?.onChange?() }
    }

    private var status: PHAuthorizationStatus { PHPhotoLibrary.authorizationStatus(for: .readWrite) }

    @MainActor
    func requestAccess(from controller: UIViewController) async {
        switch status {
        case .notDetermined:
            _ = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
        case .limited:
            await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
                PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: controller) { _ in
                    continuation.resume()
                }
            }
        case .denied:
            if let settings = URL(string: UIApplication.openSettingsURLString) {
                await UIApplication.shared.open(settings)
            }
        default:
            break
        }
    }

    @MainActor
    func list() async -> [String: Any] {
        let current = status
        let label: String
        switch current {
        case .authorized: label = "authorized"
        case .limited: label = "limited"
        case .notDetermined: label = "notDetermined"
        case .restricted: label = "restricted"
        case .denied: label = "denied"
        @unknown default: label = "restricted"
        }
        guard current == .authorized || current == .limited else { return ["access": label, "photos": []] }
        // Enumerate metadata away from the UI thread and leave image reads to the visible cards.
        let items = await Task.detached(priority: .userInitiated) { () -> [[String: Any]] in
            let options = PHFetchOptions()
            options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
            options.predicate = NSPredicate(format: "mediaType == %d OR mediaType == %d",
                                            PHAssetMediaType.image.rawValue, PHAssetMediaType.video.rawValue)
            let assets = PHAsset.fetchAssets(with: options)
            let formatter = DateFormatter()
            formatter.calendar = Calendar(identifier: .gregorian)
            formatter.locale = Locale(identifier: "en_US_POSIX")
            formatter.timeZone = .current
            formatter.dateFormat = "yyyy-MM-dd"
            var rows: [[String: Any]] = []
            rows.reserveCapacity(assets.count)
            assets.enumerateObjects { asset, _, _ in
                rows.append([
                    "id": asset.localIdentifier,
                    "date": asset.creationDate.map(formatter.string(from:)) ?? "undated",
                    "source": "ios",
                    "kind": asset.mediaType == .video ? "video" : asset.mediaSubtypes.contains(.photoLive) ? "live" : "photo",
                    "duration": asset.duration,
                    "width": asset.pixelWidth,
                    "height": asset.pixelHeight
                ])
            }
            return rows
        }.value
        return ["access": label, "photos": items]
    }

    func asset(_ id: String) -> PHAsset? {
        let found = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject
        guard let found, found.mediaType == .image || found.mediaType == .video else { return nil }
        return found
    }

    @MainActor
    func writeShareFile(for id: String, in directory: URL) async throws -> URL {
        guard let asset = asset(id) else { throw PhotoAdapterError.shareUnavailable }
        let resources = PHAssetResource.assetResources(for: asset)
        let types: [PHAssetResourceType] = asset.mediaType == .video ? [.fullSizeVideo, .video] : [.fullSizePhoto, .photo]
        guard let resource = types.lazy.compactMap({ type in resources.first { $0.type == type } }).first else {
            throw PhotoAdapterError.shareUnavailable
        }
        let name = (resource.originalFilename as NSString).lastPathComponent
        guard !name.isEmpty, name != ".", name != ".." else { throw PhotoAdapterError.shareUnavailable }
        let file = directory.appendingPathComponent(name, isDirectory: false)
        let options = PHAssetResourceRequestOptions()
        options.isNetworkAccessAllowed = false
        do {
            try await PHAssetResourceManager.default().writeData(for: resource, toFile: file, options: options)
        } catch {
            throw PhotoAdapterError.shareUnavailable
        }
        return file
    }

    @MainActor
    func sizes(of ids: [String]) async -> [String: Any] {
        var result: [String: Any] = [:]
        for id in ids {
            if let known = knownSizes[id] {
                result[id] = known
                continue
            }
            guard let asset = asset(id) else {
                result[id] = NSNull()
                continue
            }
            let request = sizeRequests[id] ?? Task { await Self.measure(asset) }
            sizeRequests[id] = request
            let size = await request.value
            sizeRequests.removeValue(forKey: id)
            knownSizes[id] = size
            result[id] = size.map { $0 as Any } ?? NSNull()
        }
        return result
    }

    private static func measure(_ asset: PHAsset) async -> Int64? {
        let resources = PHAssetResource.assetResources(for: asset)
        if asset.mediaType == .video {
            guard let original = resources.first(where: { $0.type == .video }) ??
                resources.first(where: { $0.type == .fullSizeVideo }) else { return nil }
            return await ResourceRead().measure(original)
        }
        // Count the original photo and its Live Photo video when present.
        let photo = resources.first { $0.type == .photo } ?? resources.first { $0.type == .fullSizePhoto }
        let video = resources.first { $0.type == .pairedVideo } ?? resources.first { $0.type == .fullSizePairedVideo }
        guard let photo else { return nil }
        var size: Int64 = 0
        for resource in [photo, video].compactMap({ $0 }) {
            guard let bytes = await ResourceRead().measure(resource) else { return nil }
            size += bytes
        }
        return size
    }

    @MainActor
    func delete(_ ids: [String], eventId: String) async throws -> DeletionReceipt {
        let distinct = Array(Set(ids))
        let targets = distinct.compactMap(asset)
        guard !targets.isEmpty, targets.count == distinct.count,
              targets.allSatisfy({ $0.canPerform(.delete) }) else {
            throw PhotoAdapterError.unavailable
        }
        let bytes = distinct.compactMap { knownSizes[$0] }
        do {
            try await PHPhotoLibrary.shared().performChanges {
                PHAssetChangeRequest.deleteAssets(targets as NSArray)
            }
        } catch {
            throw PhotoAdapterError.rejected
        }
        for id in distinct { knownSizes.removeValue(forKey: id) }
        return DeletionReceipt(ids: distinct, event: [
            "id": eventId,
            "at": ISO8601DateFormatter().string(from: Date()),
            "source": "ios",
            "count": targets.count,
            "bytes": bytes.reduce(0, +),
            "unknown": targets.count - bytes.count
        ])
    }
}

private enum PhotoAdapterError: LocalizedError {
    case unavailable, rejected, shareUnavailable
    var errorDescription: String? {
        switch self {
        case .unavailable: return "部分照片已不可访问或无法删除，待删除列表已保留。"
        case .rejected: return "系统未完成删除，待删除列表已保留。"
        case .shareUnavailable: return "无法读取本机文件。如果照片仅存于 iCloud，请先在系统相册中下载。"
        }
    }
}

private final class ResourceRead {
    private let manager = PHAssetResourceManager.default()
    private let lock = NSLock()
    private var received: Int64 = 0
    private var continuation: CheckedContinuation<Int64?, Never>?

    func measure(_ resource: PHAssetResource) async -> Int64? {
        let options = PHAssetResourceRequestOptions()
        options.isNetworkAccessAllowed = false
        return await withCheckedContinuation { continuation in
            self.continuation = continuation
            let id = manager.requestData(for: resource, options: options, dataReceivedHandler: { data in
                self.lock.lock()
                self.received += Int64(data.count)
                self.lock.unlock()
            }, completionHandler: { error in
                self.complete(success: error == nil)
            })
            DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 8) {
                if self.complete(success: false) { self.manager.cancelDataRequest(id) }
            }
        }
    }

    @discardableResult
    private func complete(success: Bool) -> Bool {
        lock.lock()
        let pending = continuation
        let size = received
        continuation = nil
        lock.unlock()
        pending?.resume(returning: success ? size : nil)
        return pending != nil
    }
}

final class ArchiveScheme: NSObject, WKURLSchemeHandler {
    private let adapter: PhotoAdapter
    private let directory = Bundle.main.resourceURL?.appendingPathComponent("web", isDirectory: true)
    private var running: [ObjectIdentifier: PHImageRequestID] = [:]

    init(adapter: PhotoAdapter) { self.adapter = adapter }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "app" else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        if url.path == "/photo" {
            servePhoto(url, task: task)
            return
        }
        let path = url.path == "/" ? "index.html" : String(url.path.dropFirst())
        guard !path.split(separator: "/").contains(".."),
              let directory, let data = try? Data(contentsOf: directory.appendingPathComponent(path)) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let types = ["html": "text/html", "css": "text/css", "js": "text/javascript",
                     "png": "image/png", "jpg": "image/jpeg", "woff2": "font/woff2",
                     "webmanifest": "application/manifest+json"]
        send(data, mime: types[url.pathExtension] ?? "text/html", to: task, url: url)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        let key = ObjectIdentifier(task as AnyObject)
        if let id = running.removeValue(forKey: key) { adapter.images.cancelImageRequest(id) }
    }

    private func servePhoto(_ url: URL, task: WKURLSchemeTask) {
        let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        guard let id = query.first(where: { $0.name == "asset" })?.value, let asset = adapter.asset(id) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let full = query.contains { $0.name == "full" && $0.value == "1" }
        let edge: CGFloat = full ? 3200 : 800
        let options = PHImageRequestOptions()
        options.isNetworkAccessAllowed = false
        options.deliveryMode = .highQualityFormat
        options.resizeMode = full ? .exact : .fast
        let key = ObjectIdentifier(task as AnyObject)
        running[key] = adapter.images.requestImage(for: asset, targetSize: CGSize(width: edge, height: edge),
                                                  contentMode: .aspectFit, options: options) { [weak self] image, info in
            guard (info?[PHImageResultIsDegradedKey] as? Bool) != true else { return }
            let data = image?.jpegData(compressionQuality: full ? 0.88 : 0.78)
            DispatchQueue.main.async {
                guard let self, self.running.removeValue(forKey: key) != nil else { return }
                if let data {
                    self.send(data, mime: "image/jpeg", to: task, url: url)
                } else {
                    task.didFailWithError(URLError(.resourceUnavailable))
                }
            }
        }
    }

    private func send(_ data: Data, mime: String, to task: WKURLSchemeTask, url: URL) {
        let encoding = mime.hasPrefix("text/") ? "utf-8" : nil
        task.didReceive(URLResponse(url: url, mimeType: mime, expectedContentLength: data.count, textEncodingName: encoding))
        task.didReceive(data)
        task.didFinish()
    }
}
