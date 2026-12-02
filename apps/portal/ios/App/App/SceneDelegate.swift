import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = MainViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

// 화면 끝 튕김 끄기 (IOS_BUILD.md A-5b, 1.1 부터)
// 맨 위 · 맨 아래를 넘겨 밀면 화면 전체가 튕기며 위 메뉴줄 · 아래 탭까지 끌려가던 문제.
// 앱 화면은 위 scene(_:willConnectTo:) 에서 코드로 만들어지므로(스토리보드 아님) 여기서 바꾼다.
// 맨 위에서 당겨 새로고침은 웹(#181)이 처리하므로 튕김을 꺼도 그대로 된다.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.scrollView.bounces = false
        webView?.scrollView.alwaysBounceVertical = false
        webView?.scrollView.alwaysBounceHorizontal = false
    }
}
