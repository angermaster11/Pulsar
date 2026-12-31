package app.pulsar.notes;

import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.CapConfig;
import com.getcapacitor.JSObject;

/**
 * Opens the online Pulsar. The page in mobile/www is shown instead while the
 * address is not known yet, or when it cannot be reached.
 */
public class MainActivity extends BridgeActivity {

    static final String OPEN_HOME = "home";
    private static final String HOME = "/app/home";
    private static final String LOCAL_HOST = "app.pulsar.local";

    /** Whether you are looking at the app right now. */
    static volatile boolean visible;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PulsarPlugin.class);
        String address = Server.address(this);
        CapConfig.Builder builder = new CapConfig.Builder(this)
            .setHostname(LOCAL_HOST)
            // Shown when Pulsar cannot be reached.
            .setErrorPath("index.html")
            .setBackgroundColor("#000000")
            .setWebContentsDebuggingEnabled(Server.isDebug(this))
            .setLoggingEnabled(Server.isDebug(this))
            .setPluginsConfiguration(new JSObject().put("SystemBars", new JSObject().put("style", "DARK")));
        if (address != null) builder.setServerUrl(address).setStartPath(HOME);
        config = builder.create();
        super.onCreate(savedInstanceState);
        if (bridge == null) return;

        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                // Capacitor would replace every error, also Pulsar's own page for a missing
                // note. Only for Vercel's error, for example when the deployment is deleted.
                boolean fromVercel = response.getResponseHeaders() != null
                    && response.getResponseHeaders().keySet().stream().anyMatch("x-vercel-error"::equalsIgnoreCase);
                if (request.isForMainFrame() && fromVercel) view.loadUrl(bridge.getErrorUrl());
            }
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView view = bridge.getWebView();
                if (view.canGoBack() && !isLocalPage(view.getUrl())) view.goBack();
                else moveTaskToBack(true);
            }
        });
        if (address != null) NewsWorker.schedule(this);
    }

    private static boolean isLocalPage(String url) {
        return url != null && LOCAL_HOST.equals(Uri.parse(url).getHost());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (bridge == null || !intent.getBooleanExtra(OPEN_HOME, false)) return;
        // Null while the app starts, which opens Home anyway.
        String url = bridge.getWebView().getUrl();
        if (url == null || isLocalPage(url) || HOME.equals(Uri.parse(url).getPath())) return;
        bridge.getWebView().loadUrl(Server.address(this) + HOME);
    }

    @Override
    public void onStart() {
        super.onStart();
        visible = true;
        // Home tells what they said. Finished downloads are not among them.
        getSystemService(NotificationManager.class).cancelAll();
    }

    @Override
    public void onStop() {
        super.onStop();
        visible = false;
        CookieManager.getInstance().flush();
        if (Server.address(this) != null && !isChangingConfigurations()) NewsWorker.lookSoon(this, 1, 1);
    }
}
