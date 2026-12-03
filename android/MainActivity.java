package com.tank.game;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * 全屏 WebView 容器：加载 assets 中的坦克大战网页版。
 * 同时把 LineOS 旋钮模块（KNOB_KEY）事件转发给网页：
 * 旋钮旋转 -> 调整炮管角度；旋钮按键 -> 发射炮弹。
 */
public class MainActivity extends Activity implements ModuleBridge.Listener {

    private static final String TAG = "TankeMain";

    private WebView webView;
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean webReady = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();

        WebView.setWebContentsDebuggingEnabled(
                (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        webView = new WebView(this);
        webView.setBackgroundColor(0xFF0F1720);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setVerticalScrollBarEnabled(false);
        webView.setLongClickable(false);
        webView.setHapticFeedbackEnabled(false);
        webView.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                return true;
            }
        });
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setTextZoom(100);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                webReady = true;
            }
        });
        webView.loadUrl("file:///android_asset/index.html");
        setContentView(webView);
        webView.requestFocus();

        ModuleBridge.setListener(this);
        ModuleBridge.setAccepting(true);
        // 拉起插件服务（若 LineOS 未自动拉起）
        try {
            startService(new Intent(this, UltrabarPluginService.class));
        } catch (Exception e) {
            Log.w(TAG, "startService failed: " + e.getMessage());
        }
    }

    /* ---------- 模块事件 -> 网页 ---------- */
    @Override
    public void onKnobRotate(int dir) {
        main.post(new Runnable() {
            @Override
            public void run() {
                if (webReady && webView != null) {
                    webView.evaluateJavascript(
                            "window.TankNative&&TankNative.onKnobRotate(" + dir + ")", null);
                }
            }
        });
    }

    @Override
    public void onKnobButton(int action) {
        if (action != 1) return; // 只处理按下
        main.post(new Runnable() {
            @Override
            public void run() {
                if (webReady && webView != null) {
                    webView.evaluateJavascript(
                            "window.TankNative&&TankNative.onKnobButton(1)", null);
                }
            }
        });
    }

    private void hideSystemUi() {
        int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            flags |= View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
        }
        getWindow().getDecorView().setSystemUiVisibility(flags);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemUi();
        ModuleBridge.setAccepting(true);
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        super.onPause();
        ModuleBridge.setAccepting(false);
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onDestroy() {
        ModuleBridge.clearListener(this);
        ModuleBridge.setAccepting(false);
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
