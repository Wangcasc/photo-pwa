# 拾光档案

### 浏览器和 PWA

在本目录运行 `python server.py`，再打开 [本机预览](http://127.0.0.1:8782/)。使用 Python 3.10 或以上版本。首次成功打开后，应用和示例照片会缓存到设备。浏览器支持时可以将应用添加到主屏幕，手机安装时需要通过 HTTPS 提供页面。

- 轮盘支持点击侧边相册、左右滑动和方向键。打开年度相册后可以按月翻页、点日期看照片和更换封面。照片轮盘约每 5.6 秒切换，拖动、悬停或打开弹窗时暂停。
- 从首页可清理全部，或按年、月、日进入清理页。竖向轮盘上下换片、向右大幅滑动中央卡片加入待删除。横向轮盘和单张大图左右换片、向上大幅滑动加入待删除。也可用垃圾桶按钮标记。之后在清单中复核、撤回或确认删除。
- 轮盘中的照片、实况和视频使用同尺寸卡片。竖向轮盘的中央卡片靠右，上下卡片向左收成弧形，指针旁显示日期和文件容量。沿待删方向拖动时，卡片边缘会逐渐透出红光。点中央卡片即可播放实况或视频，划走会停止。长按打开详情或放大播放，支持双指缩放和拖动画面。iPhone 实况和容量读取使用 PhotoKit 已存到设备的内容，浏览器可以播放导入的视频文件。
- 清理页的「恢复上一张」会把当前范围内最近加入待删除的照片放回轮盘中央，即使已经划完这一组。已确认删除的照片不在此功能的范围内。
- 手机首页点「从系统相册选照片」，在 Safari 的系统选单里选「照片图库」后多选。应用会用选中的照片生成真实年度相册，可用「继续从相册选照片」补选。日期优先使用 EXIF 拍摄时间，无有效 EXIF 时使用文件修改时间。浏览器以 IndexedDB 保存导入副本、待删除清单、主题和记录。
- iOS 的浏览器和 PWA 通过系统选图器读取你主动选择的照片。待删除列表可以点开大图对照，系统原件在 iPhone 的「照片」中删除。应用内的「移除本机副本」只清理浏览器副本。
- 在桌面 Chrome 或 Edge 的 HTTPS 页面或 localhost 打开「选择文件夹」，可读取所选文件夹及子文件夹的照片，直接按日期整理原文件。右滑只加入待删除清单，确认「删除文件夹原件」后才会移除文件。通过「刷新文件夹」读取其他程序的更改。浏览器可能要求重新授权。支持文件夹导入的其他浏览器会显示「导入文件夹副本」。
- 设置中收录单词 App 现有的 15 套主题。默认使用「琥珀夜幕」。支持关闭轮播，也会尊重系统的减少动态效果设置。

### iPhone 安装 PWA

将网页部署到 HTTPS 后，用 Safari 打开，点「分享」→「添加到主屏幕」。首次载入后，PWA 可离线使用本机已导入的照片。当前同一 Wi‑Fi 下的 HTTP 实测入口可验证系统选图和整理流程，正式离线安装需要 HTTPS。

### Windows 上构建 iPhone 测试版

完整访问系统相册和删除原件由 `ios` 工程里的 PhotoKit 外壳提供，界面仍加载 `web` 里的同一份代码。

#### 普通 Apple 账号个人测试

把本目录推送到 GitHub 私有仓库。在仓库的 **Actions → iPhone personal test package → Run workflow** 手动运行构建。成功后，从 **Artifacts** 下载 `PhotoArchive-unsigned`，解压得到 `PhotoArchive-unsigned.ipa`。工作流生成 iPhone 真机包，Apple 账号信息留在本地签名工具中。

Windows 上可通过 AltServer 托盘菜单的 **Sideload .ipa** 直接用自己的 Apple 账号签名安装。也可以在 iPhone 上用 AltStore Classic 的 **My Apps → +** 导入 IPA。个人签名通常需要每 7 天刷新一次，可再次用 AltServer 覆盖安装，或在 AltStore 里为它管理的应用点 **Refresh All**。设备要求 iOS 17 或以上，按系统提示开启开发者模式。

[AltStore Classic 项目说明](https://github.com/altstoreio/AltStore) · [Apple 免费个人签名限制](https://developer.apple.com/support/compare-memberships/)

#### TestFlight 分发

可以把本目录作为一个私有 Git 仓库连接到 Codemagic。运行 `ios-build-check` 可以云端编译模拟器目标，产物用于检查构建。

通过 TestFlight 在 iPhone 上测试时，使用有 Apple Developer Program 会员资格的账号，在 Apple Developer 注册 Bundle ID，然后在 App Store Connect 创建对应的应用记录。在 `codemagic.yaml` 中把 `com.example.photoarchive` 改成同一个 Bundle ID。按 Codemagic 的 iOS 签名说明准备 Apple Distribution 证书与对应 App Store 描述文件，并添加名为 `PhotoArchive` 的 App Store Connect API 集成。密钥只填入平台的集成设置。

运行 `ios-testflight` 会在云端生成签名的 IPA 并上传 App Store Connect。待 Apple 处理完毕后，在 TestFlight 中把构建加入内部测试组，用 iPhone 上的 TestFlight 安装。工作流只上传构建，正式上架和外部测试均在 App Store Connect 中单独配置。

[Codemagic iOS 签名](https://docs.codemagic.io/yaml-code-signing/signing-ios/) · [Apple TestFlight 内部测试](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)

### 整理记录同步

通过「账号与同步」可以新建、切换本机账号。每个账号独立保存整理记录、待删除清单、导入副本、文件夹选择和主题。旧版本数据由默认「本机账号」保留。

网页自动填写当前站点地址。启动、整理、切换账号和网络恢复时都只读写本机。首次同步可创建服务器账号，其他设备用同一账号密码点击「立即同步」即可获取该账号的整理记录。每次执行时输入密码，密码不保存在客户端。

`POST /api/account-sync` 只同步真实整理记录的操作编号、时间、来源类型、照片数量、已知容量和容量未知的数量。SQLite 按账号和操作编号去重。热力图按整理年月汇总，可以点按月份查看明细。示例数据、照片、文件名和照片标识均留在客户端。数据库默认在 `data/cleanup.sqlite3`，可用 `--db` 改路径。

在线部署需使用 HTTPS 反向代理。若网页和接口部署在不同站点，可通过 `PHOTO_ALLOWED_ORIGINS` 添加网页源。电脑的 localhost 可用于 HTTP 自测。旧版令牌接口 `/api/cleanup` 仍可通过 `PHOTO_SYNC_TOKEN` 启用，其汇总独立保存。

### 素材

样片来自 Unsplash，打包到应用以支持离线预览。日期与清理统计为演示数据。 [Unsplash 许可](https://unsplash.com/license)

拍摄时间读取使用 exifr，年度数字使用 Instrument Serif，许可随应用资源提供。
