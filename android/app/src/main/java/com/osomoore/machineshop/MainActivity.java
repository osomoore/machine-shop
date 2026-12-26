package com.osomoore.machineshop;

import android.app.Activity;
import android.app.UiModeManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** One full-screen WebView with the public site. Games and controller support come from there, so this app rarely changes. */
public class MainActivity extends Activity {
    private static final String HOME = "https://osomoore.github.io/machine-shop/";
    private static final long STALE_MS = 10 * 60 * 1000L;
    private static final long HOLD_MS = 1000L;

    private WebView web;
    private boolean broken = false;   // the "no connection" page is up
    private long pausedAt = 0;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        open();
    }

    private boolean isTv() {
        UiModeManager ui = (UiModeManager) getSystemService(UI_MODE_SERVICE);
        return ui != null && ui.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION
                || getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK);
    }

    private void open() {
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(0x4D, 0x68, 0x5C));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        // The site shows its TV layout and lets the remote move the pointer when it sees this.
        if (isTv()) s.setUserAgentString(s.getUserAgentString() + " MachineShopTV/1");
        WebView.setWebContentsDebuggingEnabled(true);   // chrome://inspect over adb, to measure games on the box

        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri to = request.getUrl();
                if (Uri.parse(HOME).getHost().equals(to.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, to)); } catch (ActivityNotFoundException e) { /* no browser on this box */ }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showBroken();
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) showBroken();
            }

            // A 3D game can run a small box out of memory. That ends the page, not the app.
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view == web) { web.destroy(); open(); }
                return true;
            }
        });
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.requestFocus();
        goHome();
    }

    private void goHome() {
        broken = false;
        web.loadUrl(HOME + "?t=" + System.currentTimeMillis());
    }

    private boolean isHome() {
        String url = web.getUrl();
        return broken || url == null || url.split("[?#]")[0].equals(HOME);
    }

    private void showBroken() {
        broken = true;
        web.loadDataWithBaseURL(null, "<body style='margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:#4d685c;color:#f1f3ee;font:28px sans-serif'>"
                + "<p style='font-size:44px;margin:0 0 16px'>No connection to Machine Shop</p><p style='margin:0'>Check the network, then press OK or A to try again.</p>", "text/html", "UTF-8", null);
    }

    @Override
    protected void onPause() {
        super.onPause();
        pausedAt = System.currentTimeMillis();
        web.onPause();
        web.pauseTimers();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.resumeTimers();
        // Look for new versions, but never throw away a running game.
        if (pausedAt != 0 && isHome() && System.currentTimeMillis() - pausedAt > STALE_MS) goHome();
        pausedAt = 0;
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    private static boolean fromController(KeyEvent e) {
        InputDevice d = e.getDevice();
        return (e.getFlags() & KeyEvent.FLAG_FALLBACK) != 0 || d != null && (d.getSources() & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int key = e.getKeyCode();
        boolean up = e.getAction() == KeyEvent.ACTION_UP;
        if (broken && up && (key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER || key == KeyEvent.KEYCODE_BUTTON_A || key == KeyEvent.KEYCODE_BUTTON_START)) {
            goHome();
            return true;
        }
        if (key == KeyEvent.KEYCODE_BACK) {
            // Back on the remote or the phone: from a game to the start page, from there out of the app.
            // A controller's B arrives here too when nothing else wanted it, and must not end a game.
            // Some controllers send Back for View, and holding that means leave, as everywhere on the site.
            boolean leave = !fromController(e) || (e.getFlags() & KeyEvent.FLAG_FALLBACK) == 0 && e.getEventTime() - e.getDownTime() > HOLD_MS;
            if (up && !e.isCanceled() && leave) { if (isHome()) finish(); else goHome(); }
            return true;
        }
        if (key == KeyEvent.KEYCODE_BUTTON_MODE) return true;
        if (key == KeyEvent.KEYCODE_DPAD_CENTER && !fromController(e)) {
            // OK on the remote is Enter for web pages.
            return super.dispatchKeyEvent(new KeyEvent(e.getDownTime(), e.getEventTime(), e.getAction(), KeyEvent.KEYCODE_ENTER, e.getRepeatCount(), e.getMetaState(), e.getDeviceId(), 0, e.getFlags(), e.getSource()));
        }
        return super.dispatchKeyEvent(e);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
